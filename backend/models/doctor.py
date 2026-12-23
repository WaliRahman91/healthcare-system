from decimal import Decimal
from uuid import UUID

from sqlalchemy import ForeignKey, Numeric, SmallInteger, String, func, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from database.sql_connection import Base


class Doctor(Base):
    """Doctor-only details. Name, email and department come from staff."""

    __tablename__ = "doctors"

    doctor_id: Mapped[UUID] = mapped_column(primary_key=True, server_default=func.gen_random_uuid())
    staff_id: Mapped[UUID] = mapped_column(ForeignKey("staff.staff_id", ondelete="CASCADE"), unique=True)
    specialization: Mapped[str] = mapped_column(String(100))
    license_number: Mapped[str] = mapped_column(String(50), unique=True)
    consultation_fee: Mapped[Decimal] = mapped_column(Numeric(10, 2), server_default=text("0"))
    years_of_experience: Mapped[int] = mapped_column(SmallInteger, server_default=text("0"))

    staff: Mapped["Staff"] = relationship(back_populates="doctor", lazy="joined", innerjoin=True)
    appointments: Mapped[list["Appointment"]] = relationship(back_populates="doctor", passive_deletes="all")

    # Read-only shortcuts, so that API responses can treat these as doctor fields.
    @property
    def full_name(self) -> str:
        return self.staff.full_name

    @property
    def email(self) -> str:
        return self.staff.email

    @property
    def phone(self) -> str | None:
        return self.staff.phone

    @property
    def is_active(self) -> bool:
        return self.staff.is_active

    @property
    def department_id(self) -> UUID | None:
        return self.staff.department_id

    @property
    def department_name(self) -> str | None:
        return self.staff.department.name if self.staff.department else None
