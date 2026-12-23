from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import Field

from schemas.common import InputModel, OutputModel, Timestamp, text

AppointmentStatus = Literal["SCHEDULED", "COMPLETED", "CANCELLED", "NO_SHOW"]


class AppointmentInput(InputModel):
    patient_id: UUID
    doctor_id: UUID
    scheduled_at: Timestamp
    duration_minutes: int = Field(default=30, ge=5, le=240)
    reason: text(255)
    status: AppointmentStatus = "SCHEDULED"


class AppointmentStatusUpdate(InputModel):
    status: AppointmentStatus


class AppointmentResponse(OutputModel):
    appointment_id: UUID
    patient_id: UUID
    patient_name: str
    patient_number: int
    doctor_id: UUID
    doctor_name: str
    department_name: str | None
    scheduled_at: datetime
    duration_minutes: int
    reason: str
    status: str
