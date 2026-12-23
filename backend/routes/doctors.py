from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import contains_eager

from models import Department, Doctor, Staff
from schemas.common import Page
from schemas.doctor_schema import DoctorCreate, DoctorResponse, DoctorUpdate
from services import hybrid_service
from utils.dependencies import AdminUser, AnyUser, DbSession
from utils.security import hash_password

router = APIRouter(prefix="/api/doctors", tags=["Doctors"])

STAFF_FIELDS = ("full_name", "email", "phone", "department_id", "is_active")
DOCTOR_FIELDS = ("specialization", "license_number", "consultation_fee", "years_of_experience")


def ensure_department(db: DbSession, department_id: UUID) -> None:
    if db.get(Department, department_id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Department not found")


@router.get("", response_model=Page[DoctorResponse])
def list_doctors(
    db: DbSession,
    user: AnyUser,
    search: str | None = None,
    department_id: UUID | None = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    query = select(Doctor).join(Doctor.staff)
    if department_id:
        query = query.where(Staff.department_id == department_id)
    if search and search.strip():
        pattern = f"%{hybrid_service.escape_like(search.strip())}%"
        query = query.where(or_(
            Staff.full_name.ilike(pattern),
            Doctor.specialization.ilike(pattern),
            Doctor.license_number.ilike(pattern),
        ))
    total = db.scalar(select(func.count()).select_from(query.with_only_columns(Doctor.doctor_id).subquery()))
    items = db.scalars(
        query.options(contains_eager(Doctor.staff).joinedload(Staff.department))
        .order_by(Staff.full_name).limit(limit).offset(offset)
    )
    return {"items": items.all(), "total": total}


@router.post("", response_model=DoctorResponse, status_code=status.HTTP_201_CREATED)
def create_doctor(data: DoctorCreate, db: DbSession, user: AdminUser):
    """Insert into staff and doctors in one transaction: both rows or neither."""
    ensure_department(db, data.department_id)
    staff = Staff(
        **data.model_dump(include=set(STAFF_FIELDS)),
        job_title="Doctor",
        role="DOCTOR",
        password_hash=hash_password(data.password),
    )
    doctor = Doctor(**data.model_dump(include=set(DOCTOR_FIELDS)), staff=staff)
    db.add(doctor)
    db.commit()
    return doctor


@router.get("/{doctor_id}", response_model=DoctorResponse)
def get_doctor(doctor_id: UUID, db: DbSession, user: AnyUser):
    return hybrid_service.ensure_doctor(db, doctor_id)


@router.put("/{doctor_id}", response_model=DoctorResponse)
def update_doctor(doctor_id: UUID, data: DoctorUpdate, db: DbSession, user: AdminUser):
    doctor = hybrid_service.ensure_doctor(db, doctor_id)
    ensure_department(db, data.department_id)
    for field in STAFF_FIELDS:
        setattr(doctor.staff, field, getattr(data, field))
    for field in DOCTOR_FIELDS:
        setattr(doctor, field, getattr(data, field))
    db.commit()
    return doctor


@router.delete("/{doctor_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_doctor(doctor_id: UUID, db: DbSession, user: AdminUser):
    """Refused if either database still refers to this doctor."""
    hybrid_service.delete_doctor(db, doctor_id)
