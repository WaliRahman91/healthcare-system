"""Shapes of the patient_activity documents in MongoDB."""

from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel

from schemas.common import InputModel, text


class ActivityNoteUpdate(InputModel):
    description: text(1000)


class ActivityNoteCreate(ActivityNoteUpdate):
    patient_id: UUID


class ActivityResponse(BaseModel):
    id: str
    patient_id: str
    patient_name: str | None
    patient_number: int | None
    activity_type: str
    description: str
    actor: dict[str, Any] | None = None
    details: dict[str, Any] = {}
    created_at: datetime
    updated_at: datetime | None = None
