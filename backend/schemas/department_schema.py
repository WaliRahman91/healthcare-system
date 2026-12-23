from uuid import UUID

from schemas.common import InputModel, OutputModel, text


class DepartmentInput(InputModel):
    name: text(100)
    location: text(100)
    phone: text(30) | None = None
    description: text(500) | None = None


class DepartmentResponse(OutputModel):
    department_id: UUID
    name: str
    location: str
    phone: str | None
    description: str | None
    doctor_count: int = 0
    staff_count: int = 0


class StaffResponse(OutputModel):
    staff_id: UUID
    full_name: str
    job_title: str
    email: str
    phone: str | None
    is_active: bool
