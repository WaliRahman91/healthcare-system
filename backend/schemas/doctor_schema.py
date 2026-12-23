from decimal import Decimal
from uuid import UUID

from pydantic import EmailStr, Field, field_validator

from schemas.common import InputModel, Money, OutputModel, text
from utils.security import check_password_rules


class DoctorUpdate(InputModel):
    # Stored in staff
    full_name: text(120)
    email: EmailStr
    phone: text(30) | None = None
    department_id: UUID
    is_active: bool = True
    # Stored in doctors
    specialization: text(100)
    license_number: text(50)
    consultation_fee: Decimal = Field(ge=0, max_digits=10, decimal_places=2)
    years_of_experience: int = Field(ge=0, le=70)

    @field_validator("email")
    @classmethod
    def lowercase_email(cls, value: str) -> str:
        return value.lower()


class DoctorCreate(DoctorUpdate):
    # The administrator chooses the first password. Only its hash is stored.
    password: str

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: str) -> str:
        return check_password_rules(value)


class DoctorResponse(OutputModel):
    doctor_id: UUID
    staff_id: UUID
    full_name: str
    email: str
    phone: str | None
    department_id: UUID | None
    department_name: str | None
    is_active: bool
    specialization: str
    license_number: str
    consultation_fee: Money
    years_of_experience: int
