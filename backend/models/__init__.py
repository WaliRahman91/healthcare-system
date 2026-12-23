"""SQLAlchemy models: one class for each PostgreSQL table.

The tables themselves are created by database/sql/schema.sql. The models
describe the same columns to Python. Importing them all here lets SQLAlchemy
resolve relationships that name another class.
"""

from models.appointment import Appointment
from models.department import Department
from models.doctor import Doctor
from models.invoice import Invoice
from models.patient import Patient
from models.payment import Payment
from models.staff import Staff

__all__ = ["Appointment", "Department", "Doctor", "Invoice", "Patient", "Payment", "Staff"]
