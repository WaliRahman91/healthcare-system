from datetime import datetime
from uuid import UUID

from sqlalchemy import DateTime, ForeignKey, String, func, true
from sqlalchemy.orm import Mapped, mapped_column, relationship

from database.sql_connection import Base


class Staff(Base):
    """Every employee. ADMIN and DOCTOR rows with a password_hash can log in."""

    __tablename__ = "staff"

    staff_id: Mapped[UUID] = mapped_column(primary_key=True, server_default=func.gen_random_uuid())
    department_id: Mapped[UUID | None] = mapped_column(ForeignKey("departments.department_id"))
    full_name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(255), unique=True)
    phone: Mapped[str | None] = mapped_column(String(30))
    job_title: Mapped[str] = mapped_column(String(80))
    role: Mapped[str] = mapped_column(String(10), server_default="STAFF")
    password_hash: Mapped[str | None] = mapped_column(String(100))
    is_active: Mapped[bool] = mapped_column(server_default=true())
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    department: Mapped["Department | None"] = relationship(back_populates="staff")
    # One-to-one: only staff members who are doctors have this row.
    doctor: Mapped["Doctor | None"] = relationship(back_populates="staff", passive_deletes="all")
