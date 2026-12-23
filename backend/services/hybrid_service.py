"""The link between PostgreSQL and MongoDB.

PostgreSQL cannot hold a foreign key to a MongoDB document, and MongoDB cannot
check that a patient exists in PostgreSQL. The functions here do that work:

  ensure_patient / ensure_doctor   check a reference before a MongoDB write
  visible_patient_ids              decide which patients a doctor may see
  find_documents                   filter MongoDB, then add names from PostgreSQL
  get_full_profile                 combine both databases into one answer
  create_medical_record            write to both databases, undo if one fails
  delete_...                       leave no orphaned documents behind
"""

import logging
import re
from datetime import datetime, timezone
from uuid import UUID

from bson import ObjectId
from fastapi import HTTPException, status
from pymongo.collection import Collection
from pymongo.errors import PyMongoError
from sqlalchemy import String, cast, or_, select
from sqlalchemy.orm import Session, joinedload, selectinload

from database.mongo_connection import lab_reports, medical_records, patient_activity, prescriptions
from models import Appointment, Doctor, Invoice, Patient, Staff
from schemas.appointment_schema import AppointmentResponse
from schemas.billing_schema import InvoiceResponse
from schemas.medical_record_schema import MedicalRecordCreate
from schemas.patient_schema import PatientResponse
from utils.dependencies import CurrentUser

logger = logging.getLogger(__name__)

MEDICAL_COLLECTIONS = (medical_records, prescriptions, lab_reports)


# ---------------------------------------------------------------------
# Checking references: the "foreign key" between the two databases
# ---------------------------------------------------------------------
def ensure_patient(db: Session, patient_id: UUID) -> Patient:
    patient = db.get(Patient, patient_id)
    if patient is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Patient not found")
    return patient


def ensure_doctor(db: Session, doctor_id: UUID) -> Doctor:
    doctor = db.get(Doctor, doctor_id)
    if doctor is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Doctor not found")
    return doctor


# ---------------------------------------------------------------------
# Access rules for doctors
# ---------------------------------------------------------------------
def visible_patient_ids(db: Session, user: CurrentUser) -> set[str] | None:
    """Patients that a user may see. None means "all" (administrators).

    A doctor sees a patient who has an appointment with them (PostgreSQL) or
    a medical record written by them (MongoDB).
    """
    if user.is_admin:
        return None
    from_appointments = db.scalars(
        select(Appointment.patient_id).where(Appointment.doctor_id == user.doctor_id).distinct()
    )
    from_records = medical_records.distinct("patient_id", {"doctor_id": str(user.doctor_id)})
    return {str(patient_id) for patient_id in from_appointments} | set(from_records)


def ensure_can_view_patient(db: Session, user: CurrentUser, patient_id: UUID | str) -> None:
    visible = visible_patient_ids(db, user)
    if visible is not None and str(patient_id) not in visible:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This patient is not under your care")


def ensure_own_doctor_id(user: CurrentUser, doctor_id: UUID | str) -> None:
    """Doctors act in their own name. Administrators may choose any doctor."""
    if not user.is_admin and str(doctor_id) != str(user.doctor_id):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You can only do this for your own work")


# ---------------------------------------------------------------------
# Reading documents
# ---------------------------------------------------------------------
def parse_object_id(value: str) -> ObjectId:
    if not ObjectId.is_valid(value):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Document not found")
    return ObjectId(value)


def get_document(collection: Collection, document_id: str) -> dict:
    document = collection.find_one({"_id": parse_object_id(document_id)})
    if document is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Document not found")
    return document


def add_names(db: Session, documents: list[dict]) -> list[dict]:
    """Join MongoDB documents with names from PostgreSQL.

    All names are fetched with one query for patients and one for doctors,
    instead of one query for each document.
    """
    patient_ids = {UUID(document["patient_id"]) for document in documents}
    doctor_ids = {UUID(document["doctor_id"]) for document in documents if "doctor_id" in document}
    patients = {
        str(row.patient_id): row
        for row in db.execute(
            select(Patient.patient_id, Patient.full_name, Patient.patient_number)
            .where(Patient.patient_id.in_(patient_ids))
        )
    }
    doctors = {
        str(row.doctor_id): row.full_name
        for row in db.execute(
            select(Doctor.doctor_id, Staff.full_name)
            .join(Staff, Staff.staff_id == Doctor.staff_id)
            .where(Doctor.doctor_id.in_(doctor_ids))
        )
    }

    result = []
    for document in documents:
        patient = patients.get(document["patient_id"])
        row = {key: str(value) if isinstance(value, ObjectId) else value for key, value in document.items()}
        row["id"] = row.pop("_id")
        row["patient_name"] = patient.full_name if patient else None
        row["patient_number"] = patient.patient_number if patient else None
        row["doctor_name"] = doctors.get(document.get("doctor_id"))
        result.append(row)
    return result


def patient_search_condition(search: str):
    """SQL condition for a search by name, number, phone or email."""
    pattern = f"%{escape_like(search.strip())}%"
    return or_(
        Patient.full_name.ilike(pattern),
        cast(Patient.patient_number, String).like(pattern),
        Patient.phone.ilike(pattern),
        Patient.email.ilike(pattern),
    )


def escape_like(value: str) -> str:
    """Treat % and _ typed by a user as ordinary characters."""
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def find_documents(
    db: Session,
    user: CurrentUser,
    collection: Collection,
    *,
    sort_field: str,
    search_fields: tuple[str, ...],
    search: str | None = None,
    patient_id: UUID | None = None,
    doctor_id: UUID | None = None,
    status_filter: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> dict:
    """Filtered, sorted list from one collection, with names added.

    The search is hybrid: patient names are matched in PostgreSQL, and the
    ids found there are combined with a text match inside MongoDB.
    """
    conditions: list[dict] = []
    visible = visible_patient_ids(db, user)
    if visible is not None:
        conditions.append({"patient_id": {"$in": list(visible)}})
    if patient_id:
        conditions.append({"patient_id": str(patient_id)})
    if doctor_id:
        conditions.append({"doctor_id": str(doctor_id)})
    if status_filter:
        conditions.append({"status": status_filter})
    if search and search.strip():
        matching_ids = db.scalars(select(Patient.patient_id).where(patient_search_condition(search)))
        text_match = {"$regex": re.escape(search.strip()), "$options": "i"}
        conditions.append({
            "$or": [{"patient_id": {"$in": [str(value) for value in matching_ids]}}]
            + [{field: text_match} for field in search_fields]
        })

    query = {"$and": conditions} if conditions else {}
    documents = list(
        collection.find(query).sort([(sort_field, -1), ("_id", -1)]).skip(offset).limit(limit)
    )
    return {"items": add_names(db, documents), "total": collection.count_documents(query)}


# ---------------------------------------------------------------------
# Full profile: one answer from both databases
# ---------------------------------------------------------------------
def get_full_profile(db: Session, user: CurrentUser, patient_id: UUID) -> dict:
    # Step 1. PostgreSQL: personal details, appointments and bills
    patient = ensure_patient(db, patient_id)
    ensure_can_view_patient(db, user, patient_id)
    appointments = db.scalars(
        select(Appointment)
        .where(Appointment.patient_id == patient_id)
        .options(
            joinedload(Appointment.patient),
            joinedload(Appointment.doctor).joinedload(Doctor.staff).joinedload(Staff.department),
        )
        .order_by(Appointment.scheduled_at.desc())
    ).all()

    # Steps 2 to 4. MongoDB: every document that stores this patient's UUID
    by_patient = {"patient_id": str(patient_id)}
    records = list(medical_records.find(by_patient).sort("visit_date", -1))
    medicines = list(prescriptions.find(by_patient).sort("issued_at", -1))
    reports = list(lab_reports.find(by_patient).sort("ordered_at", -1))
    activity = list(patient_activity.find(by_patient).sort("created_at", -1).limit(50))

    # Step 5. Combine everything into one response
    return {
        "patient": PatientResponse.model_validate(patient),
        "appointments": [AppointmentResponse.model_validate(row) for row in appointments],
        "billing": get_patient_billing(db, patient_id) if user.is_admin else None,
        "medical_records": add_names(db, records),
        "prescriptions": add_names(db, medicines),
        "lab_reports": add_names(db, reports),
        "activity": add_names(db, activity),
    }


def get_patient_billing(db: Session, patient_id: UUID) -> dict:
    invoices = db.scalars(
        select(Invoice)
        .where(Invoice.patient_id == patient_id)
        .options(joinedload(Invoice.patient), selectinload(Invoice.payments))
        .order_by(Invoice.issued_on.desc(), Invoice.invoice_number.desc())
    ).all()
    invoiced = sum(invoice.amount for invoice in invoices)
    paid = sum(invoice.amount_paid for invoice in invoices)
    return {
        "total_invoiced": float(invoiced),
        "total_paid": float(paid),
        "outstanding": float(invoiced - paid),
        "invoices": [InvoiceResponse.model_validate(invoice) for invoice in invoices],
    }


# ---------------------------------------------------------------------
# Writing to both databases
# ---------------------------------------------------------------------
def log_activity(
    patient_id: UUID | str, user: CurrentUser, activity_type: str, description: str, **details
) -> None:
    """Add one line to the patient's timeline in MongoDB.

    The timeline is a convenience. If writing it fails, the main operation has
    already succeeded, so the error is logged and not shown to the user.
    """
    try:
        patient_activity.insert_one({
            "patient_id": str(patient_id),
            "activity_type": activity_type,
            "description": description,
            "actor": {"staff_id": str(user.staff_id), "name": user.full_name, "role": user.role},
            "details": details,
            "created_at": datetime.now(timezone.utc),
        })
    except PyMongoError:
        logger.exception("Could not write to patient_activity")


def create_medical_record(db: Session, user: CurrentUser, data: MedicalRecordCreate) -> dict:
    """Save a consultation in MongoDB and complete its appointment in PostgreSQL.

    A PostgreSQL transaction cannot include MongoDB. If the second write fails,
    the first one is undone by deleting the document (a compensating action).
    """
    ensure_patient(db, data.patient_id)
    ensure_doctor(db, data.doctor_id)
    ensure_own_doctor_id(user, data.doctor_id)
    ensure_can_view_patient(db, user, data.patient_id)

    appointment = None
    if data.appointment_id:
        appointment = db.get(Appointment, data.appointment_id)
        if (
            appointment is None
            or appointment.patient_id != data.patient_id
            or appointment.doctor_id != data.doctor_id
        ):
            raise HTTPException(
                status.HTTP_409_CONFLICT, "The appointment belongs to another patient or doctor"
            )

    document = data.model_dump(exclude_none=True)
    document.update(
        patient_id=str(data.patient_id),
        doctor_id=str(data.doctor_id),
        created_at=datetime.now(timezone.utc),
    )
    if data.appointment_id:
        document["appointment_id"] = str(data.appointment_id)

    inserted_id = medical_records.insert_one(document).inserted_id
    if appointment is not None:
        try:
            appointment.status = "COMPLETED"
            db.commit()
        except Exception:
            db.rollback()
            medical_records.delete_one({"_id": inserted_id})
            raise

    log_activity(
        data.patient_id, user, "MEDICAL_RECORD_CREATED",
        f"Consultation recorded: {data.diagnosis}", diagnosis=data.diagnosis,
    )
    return add_names(db, [document])[0]


def delete_patient(db: Session, patient_id: UUID) -> None:
    """Delete a patient from both databases.

    flush() sends the DELETE to PostgreSQL without making it final. If the
    patient has invoices, PostgreSQL refuses here and MongoDB is not touched.
    Only when that worked are the documents removed and the change committed.
    """
    db.delete(ensure_patient(db, patient_id))
    db.flush()
    by_patient = {"patient_id": str(patient_id)}
    for collection in (*MEDICAL_COLLECTIONS, patient_activity):
        collection.delete_many(by_patient)
    db.commit()


def delete_appointment(db: Session, appointment: Appointment) -> None:
    """Delete an appointment and remove references to it from MongoDB.

    The medical record itself is kept. Only its appointment_id is removed, just
    as ON DELETE SET NULL does for invoices inside PostgreSQL.
    """
    db.delete(appointment)
    db.flush()
    medical_records.update_many(
        {"appointment_id": str(appointment.appointment_id)}, {"$unset": {"appointment_id": ""}}
    )
    db.commit()


def delete_medical_record(document: dict) -> None:
    """Delete a record. Its prescriptions stay, but no longer refer to it."""
    prescriptions.update_many(
        {"medical_record_id": document["_id"]}, {"$unset": {"medical_record_id": ""}}
    )
    medical_records.delete_one({"_id": document["_id"]})


def delete_doctor(db: Session, doctor_id: UUID) -> None:
    """Delete a doctor who is not referenced anywhere.

    PostgreSQL protects appointments with ON DELETE RESTRICT. References from
    MongoDB have to be checked here.
    """
    doctor = ensure_doctor(db, doctor_id)
    by_doctor = {"doctor_id": str(doctor_id)}
    if any(collection.find_one(by_doctor, {"_id": 1}) for collection in MEDICAL_COLLECTIONS):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "This doctor has medical documents and cannot be deleted. Deactivate the account instead.",
        )
    # Deleting the staff row also deletes the doctors row (ON DELETE CASCADE).
    db.delete(doctor.staff)
    db.commit()
