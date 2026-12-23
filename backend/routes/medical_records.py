from datetime import datetime, timezone
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query, status

from database.mongo_connection import medical_records
from schemas.common import Page
from schemas.medical_record_schema import MedicalRecordCreate, MedicalRecordResponse, MedicalRecordUpdate
from services import hybrid_service
from utils.dependencies import AdminUser, AnyUser, DbSession

router = APIRouter(prefix="/api/medical-records", tags=["Medical records"])


@router.get("", response_model=Page[MedicalRecordResponse])
def list_medical_records(
    db: DbSession,
    user: AnyUser,
    search: str | None = None,
    patient_id: UUID | None = None,
    doctor_id: UUID | None = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    return hybrid_service.find_documents(
        db, user, medical_records,
        sort_field="visit_date", search_fields=("diagnosis", "symptoms"),
        search=search, patient_id=patient_id, doctor_id=doctor_id, limit=limit, offset=offset,
    )


@router.post("", response_model=MedicalRecordResponse, status_code=status.HTTP_201_CREATED)
def create_medical_record(data: MedicalRecordCreate, db: DbSession, user: AnyUser):
    """Hybrid write: MongoDB document + appointment status in PostgreSQL."""
    return hybrid_service.create_medical_record(db, user, data)


@router.get("/{record_id}", response_model=MedicalRecordResponse)
def get_medical_record(record_id: str, db: DbSession, user: AnyUser):
    document = hybrid_service.get_document(medical_records, record_id)
    hybrid_service.ensure_can_view_patient(db, user, document["patient_id"])
    return hybrid_service.add_names(db, [document])[0]


@router.put("/{record_id}", response_model=MedicalRecordResponse)
def update_medical_record(record_id: str, data: MedicalRecordUpdate, db: DbSession, user: AnyUser):
    """Doctors can correct the records that they wrote themselves."""
    document = hybrid_service.get_document(medical_records, record_id)
    hybrid_service.ensure_own_doctor_id(user, document["doctor_id"])
    changes = data.model_dump()
    changes["vitals"] = data.vitals.model_dump(exclude_none=True)
    changes["updated_at"] = datetime.now(timezone.utc)
    medical_records.update_one({"_id": document["_id"]}, {"$set": changes})
    hybrid_service.log_activity(
        document["patient_id"], user, "MEDICAL_RECORD_UPDATED", f"Medical record updated: {data.diagnosis}"
    )
    return hybrid_service.add_names(db, [{**document, **changes}])[0]


@router.delete("/{record_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_medical_record(record_id: str, user: AdminUser):
    document = hybrid_service.get_document(medical_records, record_id)
    hybrid_service.delete_medical_record(document)
    hybrid_service.log_activity(
        document["patient_id"], user, "MEDICAL_RECORD_DELETED",
        f"Medical record deleted: {document['diagnosis']}",
    )
