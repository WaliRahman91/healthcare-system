from uuid import UUID

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import func, select

from models import Department, Doctor, Staff
from schemas.common import Page
from schemas.department_schema import DepartmentInput, DepartmentResponse, StaffResponse
from utils.dependencies import AdminUser, AnyUser, DbSession

router = APIRouter(prefix="/api/departments", tags=["Departments"])


def get_or_404(db: DbSession, department_id: UUID) -> Department:
    department = db.get(Department, department_id)
    if department is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Department not found")
    return department


@router.get("", response_model=Page[DepartmentResponse])
def list_departments(db: DbSession, user: AnyUser):
    """Departments with their number of staff and doctors (LEFT JOIN + GROUP BY)."""
    rows = db.execute(
        select(
            *Department.__table__.columns,
            func.count(Staff.staff_id).label("staff_count"),
            func.count(Doctor.doctor_id).label("doctor_count"),
        )
        .outerjoin(Staff, Staff.department_id == Department.department_id)
        .outerjoin(Doctor, Doctor.staff_id == Staff.staff_id)
        .group_by(Department.department_id)
        .order_by(Department.name)
    ).all()
    return {"items": rows, "total": len(rows)}


@router.post("", response_model=DepartmentResponse, status_code=status.HTTP_201_CREATED)
def create_department(data: DepartmentInput, db: DbSession, user: AdminUser):
    department = Department(**data.model_dump())
    db.add(department)
    db.commit()
    return department


@router.get("/{department_id}/staff", response_model=Page[StaffResponse])
def list_department_staff(department_id: UUID, db: DbSession, user: AdminUser):
    get_or_404(db, department_id)
    staff = db.scalars(
        select(Staff).where(Staff.department_id == department_id).order_by(Staff.job_title, Staff.full_name)
    ).all()
    return {"items": staff, "total": len(staff)}


@router.put("/{department_id}", response_model=DepartmentResponse)
def update_department(department_id: UUID, data: DepartmentInput, db: DbSession, user: AdminUser):
    department = get_or_404(db, department_id)
    for field, value in data.model_dump().items():
        setattr(department, field, value)
    db.commit()
    return department


@router.delete("/{department_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_department(department_id: UUID, db: DbSession, user: AdminUser):
    """Refused by PostgreSQL (ON DELETE RESTRICT) while staff belong to it."""
    db.delete(get_or_404(db, department_id))
    db.commit()
