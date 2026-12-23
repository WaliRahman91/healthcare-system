"""Application entry point.  Start with:  uvicorn main:app --reload"""

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pymongo.errors import PyMongoError
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError, OperationalError

from config import CORS_ORIGINS
from database.mongo_connection import client, mongo_db
from database.sql_connection import engine
from routes import (
    analytics,
    appointments,
    auth,
    billing,
    departments,
    doctors,
    lab_reports,
    medical_records,
    patient_activity,
    patients,
    prescriptions,
)

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    yield
    # Close the connections of both databases when the server stops.
    engine.dispose()
    client.close()


app = FastAPI(
    title="Smart Healthcare Data Management System",
    description="Hybrid database project: PostgreSQL for structured data, MongoDB for medical documents.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)

for module in (
    auth, patients, doctors, departments, appointments, medical_records,
    prescriptions, lab_reports, patient_activity, billing, analytics,
):
    app.include_router(module.router)


# ---------------------------------------------------------------------
# Errors. Every error answer has a readable "detail" text.
# ---------------------------------------------------------------------
# PostgreSQL reports which constraint was broken. This table turns the name
# of the constraint into a sentence for the user.
CONSTRAINT_MESSAGES = {
    "uq_departments_name": "A department with this name already exists",
    "uq_staff_email": "This email address is already used by another staff member",
    "uq_doctors_license": "This license number already belongs to another doctor",
    "uq_patients_email": "This email address already belongs to another patient",
    "uq_appointments_doctor_slot": "The doctor already has an appointment at this time",
    "uq_invoices_appointment": "This appointment already has an invoice",
    "fk_staff_department": "This department still has staff members and cannot be deleted",
    "fk_appointments_doctor": "This doctor has appointments and cannot be deleted. "
                              "Deactivate the account instead.",
    "fk_invoices_patient": "This patient has invoices and cannot be deleted. "
                           "Billing history must be kept.",
}


@app.exception_handler(IntegrityError)
def handle_integrity_error(request: Request, error: IntegrityError):
    diagnostics = getattr(error.orig, "diag", None)
    constraint = getattr(diagnostics, "constraint_name", None)
    message = CONSTRAINT_MESSAGES.get(constraint, "The change conflicts with existing data")
    return JSONResponse({"detail": message}, status_code=409)


@app.exception_handler(RequestValidationError)
def handle_validation_error(request: Request, error: RequestValidationError):
    problems = []
    for item in error.errors():
        # ("body", "vitals", "heart_rate") becomes "vitals heart rate"
        field = " ".join(str(part) for part in item["loc"][1:]).replace("_", " ")
        message = item["msg"].removeprefix("Value error, ")
        problems.append(f"{field}: {message}" if field else message)
    return JSONResponse({"detail": ". ".join(problems)}, status_code=422)


@app.exception_handler(OperationalError)
def handle_postgres_down(request: Request, error: OperationalError):
    logger.error("PostgreSQL error: %s", error)
    return JSONResponse({"detail": "PostgreSQL is not available"}, status_code=503)


@app.exception_handler(PyMongoError)
def handle_mongo_error(request: Request, error: PyMongoError):
    logger.error("MongoDB error: %s", error)
    return JSONResponse({"detail": "MongoDB is not available"}, status_code=503)


@app.get("/api/health", tags=["Health"])
def check_health():
    """Ask both databases for an answer. An error becomes a 503 response."""
    with engine.connect() as connection:
        connection.execute(text("SELECT 1"))
    mongo_db.command("ping")
    return {"postgresql": "connected", "mongodb": "connected"}
