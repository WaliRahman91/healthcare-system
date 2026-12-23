"""Shapes of the lab_reports documents in MongoDB."""

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field, model_validator

from schemas.common import InputModel, text

LabStatus = Literal["PENDING", "COMPLETED"]


class LabResult(InputModel):
    """Embedded in the results array. A value may be a number or text."""

    parameter: text(100)
    value: float | text(100)
    unit: text(30) | None = None
    reference_range: text(60) | None = None
    flag: Literal["LOW", "NORMAL", "HIGH", "ABNORMAL"] = "NORMAL"


class LabReportUpdate(InputModel):
    test_name: text(120)
    category: text(80) | None = None
    status: LabStatus = "PENDING"
    results: list[LabResult] = Field(default_factory=list, max_length=100)
    remarks: text(2000) | None = None

    @model_validator(mode="after")
    def completed_needs_results(self):
        if self.status == "COMPLETED" and not self.results:
            raise ValueError("Add at least one result before completing the report")
        return self


class LabReportCreate(LabReportUpdate):
    patient_id: UUID
    doctor_id: UUID


class LabReportResponse(BaseModel):
    id: str
    patient_id: str
    patient_name: str | None
    patient_number: int | None
    doctor_id: str
    doctor_name: str | None
    test_name: str
    category: str | None = None
    status: str
    results: list[dict[str, Any]]
    remarks: str | None = None
    ordered_at: datetime
    reported_at: datetime | None = None
