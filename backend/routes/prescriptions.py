from datetime import datetime, timezone
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, status

from database.mongo_connection import medical_records, prescriptions
from schemas.common import Page
from schemas.prescription_schema import (
    PrescriptionCreate,
    PrescriptionResponse,
    PrescriptionStatus,
    PrescriptionUpdate,
)
from services import hybrid_service
from utils.dependencies import AnyUser, DbSession

router = APIRouter(prefix="/api/prescriptions", tags=["Prescriptions"])


def to_document(data: PrescriptionUpdate) -> dict:
    return {
        "medications": [medicine.model_dump(exclude_none=True) for medicine in data.medications],
        "status": data.status,
        "notes": data.notes,
    }


def medicine_names(document: dict) -> str:
    return ", ".join(medicine["name"] for medicine in document["medications"])


@router.get("", response_model=Page[PrescriptionResponse])
def list_prescriptions(
    db: DbSession,
    user: AnyUser,
    search: str | None = None,
    status_filter: Annotated[PrescriptionStatus | None, Query(alias="status")] = None,
    patient_id: UUID | None = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    return hybrid_service.find_documents(
        db, user, prescriptions,
        sort_field="issued_at", search_fields=("medications.name",),
        search=search, patient_id=patient_id, status_filter=status_filter, limit=limit, offset=offset,
    )


@router.post("", response_model=PrescriptionResponse, status_code=status.HTTP_201_CREATED)
def create_prescription(data: PrescriptionCreate, db: DbSession, user: AnyUser):
    hybrid_service.ensure_patient(db, data.patient_id)
    hybrid_service.ensure_doctor(db, data.doctor_id)
    hybrid_service.ensure_own_doctor_id(user, data.doctor_id)
    hybrid_service.ensure_can_view_patient(db, user, data.patient_id)

    document = {
        "patient_id": str(data.patient_id),
        "doctor_id": str(data.doctor_id),
        **to_document(data),
        "issued_at": datetime.now(timezone.utc),
    }
    if data.medical_record_id:
        record = hybrid_service.get_document(medical_records, data.medical_record_id)
        if record["patient_id"] != document["patient_id"]:
            raise HTTPException(status.HTTP_409_CONFLICT, "The medical record belongs to another patient")
        document["medical_record_id"] = record["_id"]

    prescriptions.insert_one(document)  # adds _id to the document
    hybrid_service.log_activity(
        data.patient_id, user, "PRESCRIPTION_CREATED",
        f"Prescribed {medicine_names(document)}", medicine_count=len(document["medications"]),
    )
    return hybrid_service.add_names(db, [document])[0]


@router.get("/{prescription_id}", response_model=PrescriptionResponse)
def get_prescription(prescription_id: str, db: DbSession, user: AnyUser):
    document = hybrid_service.get_document(prescriptions, prescription_id)
    hybrid_service.ensure_can_view_patient(db, user, document["patient_id"])
    return hybrid_service.add_names(db, [document])[0]


@router.put("/{prescription_id}", response_model=PrescriptionResponse)
def update_prescription(prescription_id: str, data: PrescriptionUpdate, db: DbSession, user: AnyUser):
    document = hybrid_service.get_document(prescriptions, prescription_id)
    hybrid_service.ensure_own_doctor_id(user, document["doctor_id"])
    changes = {**to_document(data), "updated_at": datetime.now(timezone.utc)}
    prescriptions.update_one({"_id": document["_id"]}, {"$set": changes})
    hybrid_service.log_activity(
        document["patient_id"], user, "PRESCRIPTION_UPDATED",
        f"Prescription updated: {medicine_names(changes)}", status=data.status,
    )
    return hybrid_service.add_names(db, [{**document, **changes}])[0]


@router.delete("/{prescription_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_prescription(prescription_id: str, user: AnyUser):
    document = hybrid_service.get_document(prescriptions, prescription_id)
    hybrid_service.ensure_own_doctor_id(user, document["doctor_id"])
    prescriptions.delete_one({"_id": document["_id"]})
    hybrid_service.log_activity(
        document["patient_id"], user, "PRESCRIPTION_DELETED",
        f"Prescription deleted: {medicine_names(document)}",
    )
