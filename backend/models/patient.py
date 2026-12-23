from datetime import date, datetime
from uuid import UUID

from sqlalchemy import DateTime, Identity, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from database.sql_connection import Base


class Patient(Base):
    """patient_id is also stored in MongoDB documents. That is the hybrid link."""

    __tablename__ = "patients"

    patient_id: Mapped[UUID] = mapped_column(primary_key=True, server_default=func.gen_random_uuid())
    patient_number: Mapped[int] = mapped_column(Identity(always=True, start=1001), unique=True)
    full_name: Mapped[str] = mapped_column(String(120), index=True)
    date_of_birth: Mapped[date]
    gender: Mapped[str] = mapped_column(String(10))
    blood_group: Mapped[str | None] = mapped_column(String(3))
    phone: Mapped[str] = mapped_column(String(30))
    email: Mapped[str | None] = mapped_column(String(255), unique=True)
    address: Mapped[str | None] = mapped_column(Text)
    emergency_contact_name: Mapped[str | None] = mapped_column(String(120))
    emergency_contact_phone: Mapped[str | None] = mapped_column(String(30))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    # passive_deletes="all" leaves CASCADE and RESTRICT to PostgreSQL.
    appointments: Mapped[list["Appointment"]] = relationship(back_populates="patient", passive_deletes="all")
    invoices: Mapped[list["Invoice"]] = relationship(back_populates="patient", passive_deletes="all")
