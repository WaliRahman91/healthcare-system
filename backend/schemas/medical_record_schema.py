"""Shapes of the medical_records documents in MongoDB."""

from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, Field

from schemas.common import InputModel, Timestamp, text


class Vitals(InputModel):
    """Embedded document. Every reading is optional."""

    temperature: float | None = Field(default=None, ge=25, le=45, description="Degrees Celsius")
    blood_pressure: str | None = Field(default=None, pattern=r"^\d{2,3}/\d{2,3}$", examples=["120/80"])
    heart_rate: int | None = Field(default=None, ge=20, le=300, description="Beats per minute")
    weight_kg: float | None = Field(default=None, gt=0, le=500)


class MedicalRecordUpdate(InputModel):
    visit_date: Timestamp
    diagnosis: text(200)
    symptoms: list[text(100)] = Field(default_factory=list, max_length=30)
    doctor_notes: text(5000) | None = None
    vitals: Vitals = Field(default_factory=Vitals)
    # The flexible part: each speciality can store its own fields.
    additional_findings: dict[str, Any] = Field(default_factory=dict)


class MedicalRecordCreate(MedicalRecordUpdate):
    patient_id: UUID
    doctor_id: UUID
    appointment_id: UUID | None = Field(
        default=None, description="If given, this appointment is marked COMPLETED in PostgreSQL"
    )


class MedicalRecordResponse(BaseModel):
    id: str
    patient_id: str
    patient_name: str | None
    patient_number: int | None
    doctor_id: str
    doctor_name: str | None
    appointment_id: str | None = None
    visit_date: datetime
    diagnosis: str
    symptoms: list[str]
    doctor_notes: str | None = None
    vitals: dict[str, Any] = {}
    additional_findings: dict[str, Any] = {}
