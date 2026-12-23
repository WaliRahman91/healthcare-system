from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query, status
from sqlalchemy import func, select

from models import Patient
from schemas.common import Page
from schemas.patient_schema import PatientInput, PatientResponse
from services import hybrid_service
from utils.dependencies import AdminUser, AnyUser, DbSession

router = APIRouter(prefix="/api/patients", tags=["Patients"])


@router.get("", response_model=Page[PatientResponse])
def list_patients(
    db: DbSession,
    user: AnyUser,
    search: str | None = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    """All patients for an administrator, own patients for a doctor."""
    query = select(Patient)
    visible = hybrid_service.visible_patient_ids(db, user)
    if visible is not None:
        query = query.where(Patient.patient_id.in_([UUID(value) for value in visible]))
    if search and search.strip():
        query = query.where(hybrid_service.patient_search_condition(search))
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    items = db.scalars(query.order_by(Patient.full_name, Patient.patient_number).limit(limit).offset(offset))
    return {"items": items.all(), "total": total}


@router.post("", response_model=PatientResponse, status_code=status.HTTP_201_CREATED)
def create_patient(data: PatientInput, db: DbSession, user: AdminUser):
    patient = Patient(**data.model_dump())
    db.add(patient)
    db.commit()
    hybrid_service.log_activity(patient.patient_id, user, "PATIENT_REGISTERED", "Patient registered")
    return patient


@router.get("/{patient_id}", response_model=PatientResponse)
def get_patient(patient_id: UUID, db: DbSession, user: AnyUser):
    patient = hybrid_service.ensure_patient(db, patient_id)
    hybrid_service.ensure_can_view_patient(db, user, patient_id)
    return patient


@router.get("/{patient_id}/full-profile")
def get_full_profile(patient_id: UUID, db: DbSession, user: AnyUser):
    """Hybrid endpoint: personal data from PostgreSQL, medical data from MongoDB."""
    return hybrid_service.get_full_profile(db, user, patient_id)


@router.put("/{patient_id}", response_model=PatientResponse)
def update_patient(patient_id: UUID, data: PatientInput, db: DbSession, user: AdminUser):
    patient = hybrid_service.ensure_patient(db, patient_id)
    changed = [field for field, value in data.model_dump().items() if getattr(patient, field) != value]
    for field in changed:
        setattr(patient, field, getattr(data, field))
    db.commit()
    if changed:
        hybrid_service.log_activity(
            patient_id, user, "PATIENT_UPDATED", "Personal details updated", changed_fields=changed
        )
    return patient


@router.delete("/{patient_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_patient(patient_id: UUID, db: DbSession, user: AdminUser):
    """Remove the patient from both databases. Refused if there are invoices."""
    hybrid_service.delete_patient(db, patient_id)
