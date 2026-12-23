from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import joinedload

from models import Appointment, Doctor, Patient, Staff
from schemas.appointment_schema import (
    AppointmentInput,
    AppointmentResponse,
    AppointmentStatus,
    AppointmentStatusUpdate,
)
from schemas.common import Page, Timestamp
from services import hybrid_service
from utils.dependencies import AnyUser, CurrentUser, DbSession

router = APIRouter(prefix="/api/appointments", tags=["Appointments"])

# Load patient, doctor, staff and department in the same query (SQL JOINs).
WITH_NAMES = (
    joinedload(Appointment.patient),
    joinedload(Appointment.doctor).joinedload(Doctor.staff).joinedload(Staff.department),
)


def get_own_appointment(db: DbSession, user: CurrentUser, appointment_id: UUID) -> Appointment:
    appointment = db.get(Appointment, appointment_id, options=WITH_NAMES)
    if appointment is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Appointment not found")
    hybrid_service.ensure_own_doctor_id(user, appointment.doctor_id)
    return appointment


def check_references(db: DbSession, user: CurrentUser, data: AppointmentInput) -> None:
    hybrid_service.ensure_patient(db, data.patient_id)
    hybrid_service.ensure_doctor(db, data.doctor_id)
    hybrid_service.ensure_own_doctor_id(user, data.doctor_id)
    hybrid_service.ensure_can_view_patient(db, user, data.patient_id)


@router.get("", response_model=Page[AppointmentResponse])
def list_appointments(
    db: DbSession,
    user: AnyUser,
    search: str | None = None,
    status_filter: Annotated[AppointmentStatus | None, Query(alias="status")] = None,
    doctor_id: UUID | None = None,
    patient_id: UUID | None = None,
    date_from: Timestamp | None = None,
    date_to: Annotated[Timestamp | None, Query(description="Not included in the range")] = None,
    order: Annotated[str, Query(pattern="^(asc|desc)$")] = "desc",
    limit: Annotated[int, Query(ge=1, le=500)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    """Doctors only receive their own appointments."""
    query = select(Appointment).join(Patient, Patient.patient_id == Appointment.patient_id)
    if not user.is_admin:
        query = query.where(Appointment.doctor_id == user.doctor_id)
    if search and search.strip():
        query = query.where(hybrid_service.patient_search_condition(search))
    if status_filter:
        query = query.where(Appointment.status == status_filter)
    if doctor_id:
        query = query.where(Appointment.doctor_id == doctor_id)
    if patient_id:
        query = query.where(Appointment.patient_id == patient_id)
    if date_from:
        query = query.where(Appointment.scheduled_at >= date_from)
    if date_to:
        query = query.where(Appointment.scheduled_at < date_to)
    total = db.scalar(
        select(func.count()).select_from(query.with_only_columns(Appointment.appointment_id).subquery())
    )
    time = Appointment.scheduled_at.asc() if order == "asc" else Appointment.scheduled_at.desc()
    items = db.scalars(
        query.options(*WITH_NAMES).order_by(time, Appointment.appointment_id).limit(limit).offset(offset)
    )
    return {"items": items.all(), "total": total}


@router.post("", response_model=AppointmentResponse, status_code=status.HTTP_201_CREATED)
def create_appointment(data: AppointmentInput, db: DbSession, user: AnyUser):
    check_references(db, user, data)
    appointment = Appointment(**data.model_dump())
    db.add(appointment)
    db.commit()
    hybrid_service.log_activity(
        data.patient_id, user, "APPOINTMENT_BOOKED",
        f"Appointment booked with {appointment.doctor_name}",
        scheduled_at=data.scheduled_at, reason=data.reason,
    )
    return appointment


@router.get("/{appointment_id}", response_model=AppointmentResponse)
def get_appointment(appointment_id: UUID, db: DbSession, user: AnyUser):
    return get_own_appointment(db, user, appointment_id)


@router.put("/{appointment_id}", response_model=AppointmentResponse)
def update_appointment(appointment_id: UUID, data: AppointmentInput, db: DbSession, user: AnyUser):
    appointment = get_own_appointment(db, user, appointment_id)
    check_references(db, user, data)
    for field, value in data.model_dump().items():
        setattr(appointment, field, value)
    db.commit()
    return appointment


@router.patch("/{appointment_id}/status", response_model=AppointmentResponse)
def update_status(appointment_id: UUID, data: AppointmentStatusUpdate, db: DbSession, user: AnyUser):
    appointment = get_own_appointment(db, user, appointment_id)
    previous = appointment.status
    if previous != data.status:
        appointment.status = data.status
        db.commit()
        hybrid_service.log_activity(
            appointment.patient_id, user, "APPOINTMENT_STATUS_CHANGED",
            f"Appointment changed to {data.status.replace('_', ' ').lower()}",
            previous_status=previous, new_status=data.status,
        )
    return appointment


@router.delete("/{appointment_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_appointment(appointment_id: UUID, db: DbSession, user: AnyUser):
    hybrid_service.delete_appointment(db, get_own_appointment(db, user, appointment_id))
