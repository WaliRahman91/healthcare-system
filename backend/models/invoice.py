from datetime import date
from decimal import Decimal
from uuid import UUID

from sqlalchemy import ForeignKey, Identity, Numeric, String, func, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from database.sql_connection import Base


class Invoice(Base):
    """A bill. What has been paid is calculated from the payments, not stored."""

    __tablename__ = "invoices"

    invoice_id: Mapped[UUID] = mapped_column(primary_key=True, server_default=func.gen_random_uuid())
    invoice_number: Mapped[int] = mapped_column(Identity(always=True, start=5001), unique=True)
    patient_id: Mapped[UUID] = mapped_column(ForeignKey("patients.patient_id"), index=True)
    appointment_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("appointments.appointment_id", ondelete="SET NULL"), unique=True
    )
    description: Mapped[str] = mapped_column(String(255))
    amount: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    issued_on: Mapped[date] = mapped_column(server_default=func.current_date())
    due_on: Mapped[date] = mapped_column(server_default=text("CURRENT_DATE + 14"))

    patient: Mapped["Patient"] = relationship(back_populates="invoices")
    payments: Mapped[list["Payment"]] = relationship(
        back_populates="invoice", passive_deletes="all", order_by="Payment.paid_at"
    )

    @property
    def patient_name(self) -> str:
        return self.patient.full_name

    @property
    def patient_number(self) -> int:
        return self.patient.patient_number

    @property
    def amount_paid(self) -> Decimal:
        return sum((payment.amount for payment in self.payments), Decimal("0.00"))

    @property
    def balance(self) -> Decimal:
        return self.amount - self.amount_paid

    @property
    def payment_status(self) -> str:
        if self.balance <= 0:
            return "PAID"
        return "PARTLY_PAID" if self.amount_paid > 0 else "UNPAID"
