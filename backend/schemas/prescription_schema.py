"""Shapes of the prescriptions documents in MongoDB."""

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field

from schemas.common import InputModel, text

PrescriptionStatus = Literal["ACTIVE", "COMPLETED", "CANCELLED"]


class Medication(InputModel):
    """Embedded in the medications array of a prescription."""

    name: text(120)
    dosage: text(60)
    frequency: text(80)
    duration_days: int | None = Field(default=None, ge=1, le=3650)
    instructions: text(300) | None = None


class PrescriptionUpdate(InputModel):
    medications: list[Medication] = Field(min_length=1, max_length=30)
    status: PrescriptionStatus = "ACTIVE"
    notes: text(2000) | None = None


class PrescriptionCreate(PrescriptionUpdate):
    patient_id: UUID
    doctor_id: UUID
    medical_record_id: str | None = Field(
        default=None, description="Reference to a medical_records document of the same patient"
    )


class PrescriptionResponse(BaseModel):
    id: str
    patient_id: str
    patient_name: str | None
    patient_number: int | None
    doctor_id: str
    doctor_name: str | None
    medical_record_id: str | None = None
    medications: list[dict[str, Any]]
    status: str
    notes: str | None = None
    issued_at: datetime
