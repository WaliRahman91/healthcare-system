from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import EmailStr, field_validator

from schemas.common import InputModel, OutputModel, text

Gender = Literal["Female", "Male", "Other"]
BloodGroup = Literal["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]


class PatientInput(InputModel):
    full_name: text(120)
    date_of_birth: date
    gender: Gender
    blood_group: BloodGroup | None = None
    phone: text(30, min_length=5)
    email: EmailStr | None = None
    address: text(500) | None = None
    emergency_contact_name: text(120) | None = None
    emergency_contact_phone: text(30) | None = None

    @field_validator("date_of_birth")
    @classmethod
    def check_date_of_birth(cls, value: date) -> date:
        if not date(1900, 1, 1) <= value <= date.today():
            raise ValueError("Date of birth must be between 1900 and today")
        return value

    @field_validator("email")
    @classmethod
    def lowercase_email(cls, value: str | None) -> str | None:
        return value.lower() if value else None


class PatientResponse(OutputModel):
    patient_id: UUID
    patient_number: int
    full_name: str
    date_of_birth: date
    gender: str
    blood_group: str | None
    phone: str
    email: str | None
    address: str | None
    emergency_contact_name: str | None
    emergency_contact_phone: str | None
    created_at: datetime
