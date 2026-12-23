from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import Field, model_validator

from schemas.common import InputModel, Money, OutputModel, text

PaymentMethod = Literal["CASH", "CARD", "BANK_TRANSFER", "INSURANCE"]


class InvoiceUpdate(InputModel):
    description: text(255)
    amount: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    issued_on: date
    due_on: date

    @model_validator(mode="after")
    def check_dates(self):
        if self.due_on < self.issued_on:
            raise ValueError("The due date cannot be before the issue date")
        return self


class InvoiceInput(InvoiceUpdate):
    patient_id: UUID
    appointment_id: UUID | None = None


class PaymentInput(InputModel):
    amount: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    method: PaymentMethod = "CASH"


class PaymentResponse(OutputModel):
    payment_id: UUID
    amount: Money
    method: str
    paid_at: datetime


class InvoiceResponse(OutputModel):
    invoice_id: UUID
    invoice_number: int
    patient_id: UUID
    patient_name: str
    patient_number: int
    appointment_id: UUID | None
    description: str
    amount: Money
    amount_paid: Money
    balance: Money
    payment_status: Literal["UNPAID", "PARTLY_PAID", "PAID"]
    issued_on: date
    due_on: date
    payments: list[PaymentResponse]
