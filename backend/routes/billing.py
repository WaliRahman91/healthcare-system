"""Invoices and payments. Only administrators can use these endpoints."""

from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import String, cast, func, or_, select
from sqlalchemy.orm import joinedload, selectinload

from models import Appointment, Invoice, Patient, Payment
from schemas.billing_schema import InvoiceInput, InvoiceResponse, InvoiceUpdate, PaymentInput
from schemas.common import Page
from services import hybrid_service
from utils.dependencies import AdminUser, DbSession

router = APIRouter(prefix="/api/invoices", tags=["Billing"])


def get_or_404(db: DbSession, invoice_id: UUID, *, lock: bool = False) -> Invoice:
    query = select(Invoice).where(Invoice.invoice_id == invoice_id)
    if lock:
        # SELECT ... FOR UPDATE: other payments for this invoice have to wait.
        query = query.with_for_update()
    invoice = db.scalar(query)
    if invoice is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Invoice not found")
    return invoice


@router.get("", response_model=Page[InvoiceResponse])
def list_invoices(
    db: DbSession,
    user: AdminUser,
    search: str | None = None,
    payment_status: Literal["UNPAID", "PARTLY_PAID", "PAID"] | None = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    # Correlated subquery: the sum of the payments of each invoice.
    paid = (
        select(func.coalesce(func.sum(Payment.amount), 0))
        .where(Payment.invoice_id == Invoice.invoice_id)
        .scalar_subquery()
    )
    query = select(Invoice).join(Patient, Patient.patient_id == Invoice.patient_id)
    if payment_status == "PAID":
        query = query.where(paid >= Invoice.amount)
    elif payment_status == "PARTLY_PAID":
        query = query.where(paid > 0, paid < Invoice.amount)
    elif payment_status == "UNPAID":
        query = query.where(paid == 0)
    if search and search.strip():
        pattern = f"%{hybrid_service.escape_like(search.strip())}%"
        query = query.where(or_(
            hybrid_service.patient_search_condition(search),
            cast(Invoice.invoice_number, String).like(pattern),
        ))
    total = db.scalar(select(func.count()).select_from(query.with_only_columns(Invoice.invoice_id).subquery()))
    items = db.scalars(
        query.options(joinedload(Invoice.patient), selectinload(Invoice.payments))
        .order_by(Invoice.issued_on.desc(), Invoice.invoice_number.desc())
        .limit(limit).offset(offset)
    )
    return {"items": items.all(), "total": total}


@router.post("", response_model=InvoiceResponse, status_code=status.HTTP_201_CREATED)
def create_invoice(data: InvoiceInput, db: DbSession, user: AdminUser):
    hybrid_service.ensure_patient(db, data.patient_id)
    if data.appointment_id:
        appointment = db.get(Appointment, data.appointment_id)
        if appointment is None or appointment.patient_id != data.patient_id:
            raise HTTPException(status.HTTP_409_CONFLICT, "The appointment belongs to another patient")
    invoice = Invoice(**data.model_dump())
    db.add(invoice)
    db.commit()
    hybrid_service.log_activity(
        data.patient_id, user, "INVOICE_CREATED",
        f"Invoice {invoice.invoice_number} created", amount=float(data.amount),
    )
    return invoice


@router.put("/{invoice_id}", response_model=InvoiceResponse)
def update_invoice(invoice_id: UUID, data: InvoiceUpdate, db: DbSession, user: AdminUser):
    invoice = get_or_404(db, invoice_id, lock=True)
    if data.amount < invoice.amount_paid:
        raise HTTPException(
            status.HTTP_409_CONFLICT, f"The amount cannot be less than the {invoice.amount_paid} already paid"
        )
    for field, value in data.model_dump().items():
        setattr(invoice, field, value)
    db.commit()
    return invoice


@router.post("/{invoice_id}/payments", response_model=InvoiceResponse, status_code=status.HTTP_201_CREATED)
def add_payment(invoice_id: UUID, data: PaymentInput, db: DbSession, user: AdminUser):
    invoice = get_or_404(db, invoice_id, lock=True)
    if data.amount > invoice.balance:
        raise HTTPException(
            status.HTTP_409_CONFLICT, f"The payment is larger than the open balance of {invoice.balance}"
        )
    db.add(Payment(invoice_id=invoice_id, **data.model_dump()))
    db.commit()
    db.refresh(invoice)
    hybrid_service.log_activity(
        invoice.patient_id, user, "PAYMENT_RECEIVED",
        f"Payment received for invoice {invoice.invoice_number}",
        amount=float(data.amount), method=data.method,
    )
    return invoice


@router.delete("/{invoice_id}/payments/{payment_id}", response_model=InvoiceResponse)
def delete_payment(invoice_id: UUID, payment_id: UUID, db: DbSession, user: AdminUser):
    """Remove a payment that was entered by mistake."""
    invoice = get_or_404(db, invoice_id, lock=True)
    payment = db.get(Payment, payment_id)
    if payment is None or payment.invoice_id != invoice_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Payment not found")
    amount = float(payment.amount)
    db.delete(payment)
    db.commit()
    db.refresh(invoice)
    hybrid_service.log_activity(
        invoice.patient_id, user, "PAYMENT_DELETED",
        f"Payment removed from invoice {invoice.invoice_number}", amount=amount,
    )
    return invoice


@router.delete("/{invoice_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_invoice(invoice_id: UUID, db: DbSession, user: AdminUser):
    """Only an invoice without payments can be deleted."""
    invoice = get_or_404(db, invoice_id, lock=True)
    if invoice.payments:
        raise HTTPException(status.HTTP_409_CONFLICT, "An invoice with payments cannot be deleted")
    db.delete(invoice)
    db.commit()
