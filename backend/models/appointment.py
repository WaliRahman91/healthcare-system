from datetime import datetime
from uuid import UUID

from sqlalchemy import DateTime, ForeignKey, SmallInteger, String, func, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from database.sql_connection import Base


class Appointment(Base):
    """Links one patient to one doctor at a certain time."""

    __tablename__ = "appointments"

    appointment_id: Mapped[UUID] = mapped_column(primary_key=True, server_default=func.gen_random_uuid())
    patient_id: Mapped[UUID] = mapped_column(ForeignKey("patients.patient_id", ondelete="CASCADE"))
    doctor_id: Mapped[UUID] = mapped_column(ForeignKey("doctors.doctor_id"))
    scheduled_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    duration_minutes: Mapped[int] = mapped_column(SmallInteger, server_default=text("30"))
    reason: Mapped[str] = mapped_column(String(255))
    status: Mapped[str] = mapped_column(String(10), server_default="SCHEDULED")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    patient: Mapped["Patient"] = relationship(back_populates="appointments")
    doctor: Mapped["Doctor"] = relationship(back_populates="appointments")

    @property
    def patient_name(self) -> str:
        return self.patient.full_name

    @property
    def patient_number(self) -> int:
        return self.patient.patient_number

    @property
    def doctor_name(self) -> str:
        return self.doctor.full_name

    @property
    def department_name(self) -> str | None:
        return self.doctor.department_name
