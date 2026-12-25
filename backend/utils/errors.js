// Errors. Every error answer has a readable "detail" text.
import mongoose from "mongoose";

/** An error with an HTTP status, for example new HttpError(404, "Patient not found"). */
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// PostgreSQL reports which constraint was broken. This table turns the name
// of the constraint into a sentence for the user.
const CONSTRAINT_MESSAGES = {
  uq_departments_name: "A department with this name already exists",
  uq_staff_email: "This email address is already used by another staff member",
  uq_doctors_license: "This license number already belongs to another doctor",
  uq_patients_email: "This email address already belongs to another patient",
  uq_appointments_doctor_slot: "The doctor already has an appointment at this time",
  uq_invoices_appointment: "This appointment already has an invoice",
  fk_staff_department: "This department still has staff members and cannot be deleted",
  fk_appointments_doctor:
    "This doctor has appointments and cannot be deleted. Deactivate the account instead.",
  fk_invoices_patient: "This patient has invoices and cannot be deleted. Billing history must be kept.",
};

const CONNECTION_CODES = ["ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "ENOTFOUND", "EPIPE"];

function isPostgresDown(error) {
  const code = String(error.code ?? error.errors?.[0]?.code ?? "");
  // Class 08 is a connection error, class 57P a server that is shutting down.
  return CONNECTION_CODES.includes(code) || /^(08|57P)/.test(code)
    || /Connection terminated|timeout exceeded when trying to connect|not queryable/.test(error.message);
}

export function handleNotFound(request, response) {
  response.status(404).json({ detail: "Not found" });
}

/** Express calls this for every error that a route throws. */
export function handleError(error, request, response, next) {
  if (error instanceof HttpError) {
    return response.status(error.status).json({ detail: error.message });
  }
  // Class 23 of the PostgreSQL error codes: a constraint was broken.
  if (/^23[0-9A-Z]{3}$/.test(error.code) && error.constraint !== undefined) {
    const detail = CONSTRAINT_MESSAGES[error.constraint] ?? "The change conflicts with existing data";
    return response.status(409).json({ detail });
  }
  if (error.type === "entity.parse.failed") {
    return response.status(400).json({ detail: "The request is not valid JSON" });
  }
  if (error.status >= 400 && error.status < 500) { // for example a request that is too large
    return response.status(error.status).json({ detail: error.message });
  }
  console.error(error);
  if (error instanceof mongoose.mongo.MongoError) {
    return response.status(503).json({ detail: "MongoDB is not available" });
  }
  if (isPostgresDown(error)) {
    return response.status(503).json({ detail: "PostgreSQL is not available" });
  }
  return response.status(500).json({ detail: "Something went wrong in the server" });
}
