// The link between PostgreSQL and MongoDB.
//
// PostgreSQL cannot hold a foreign key to a MongoDB document, and MongoDB cannot
// check that a patient exists in PostgreSQL. The functions here do that work:
//
//   ensurePatient / ensureDoctor   check a reference before a MongoDB write
//   visiblePatientIds              decide which patients a doctor may see
//   addNames                       join MongoDB documents with names from SQL
//   getFullProfile                 combine both databases into one answer
//   createMedicalRecord            write to both databases, undo if one fails
//   delete...                      leave no orphaned documents behind
import { db, ObjectId } from "../database/mongo.js";
import { query, transaction } from "../database/postgres.js";
import { isAdmin } from "../utils/auth.js";
import { HttpError } from "../utils/errors.js";
import { toPage } from "../utils/pages.js";
import { findInvoices } from "./billing_service.js";

// ---------------------------------------------------------------------
// Checking references: the "foreign key" between the two databases
// ---------------------------------------------------------------------
export async function ensurePatient(patientId) {
  const [patient] = await query("SELECT * FROM patients WHERE patient_id = $1", [patientId]);
  if (!patient) throw new HttpError(404, "Patient not found");
  return patient;
}

export async function ensureDoctor(doctorId) {
  // A doctor's name, email and department are stored in staff.
  const [doctor] = await query(
    `SELECT doc.doctor_id, doc.staff_id, s.full_name, s.email, s.phone,
            s.department_id, d.name AS department_name, s.is_active,
            doc.specialization, doc.license_number, doc.consultation_fee, doc.years_of_experience
     FROM doctors doc
     JOIN staff s            ON s.staff_id = doc.staff_id
     LEFT JOIN departments d ON d.department_id = s.department_id
     WHERE doc.doctor_id = $1`,
    [doctorId]
  );
  if (!doctor) throw new HttpError(404, "Doctor not found");
  return doctor;
}

// ---------------------------------------------------------------------
// Access rules for doctors
// ---------------------------------------------------------------------
/**
 * Patients that a user may see. null means "all" (administrators).
 *
 * A doctor sees a patient who has an appointment with them (PostgreSQL) or
 * a medical record written by them (MongoDB).
 */
export async function visiblePatientIds(user) {
  if (isAdmin(user)) return null;
  const fromAppointments = await query(
    "SELECT DISTINCT patient_id FROM appointments WHERE doctor_id = $1", [user.doctor_id]
  );
  const fromRecords = await db.medical_records.distinct("patient_id", { doctor_id: user.doctor_id });
  return [...new Set([...fromAppointments.map((row) => row.patient_id), ...fromRecords])];
}

export async function ensureCanViewPatient(user, patientId) {
  const visible = await visiblePatientIds(user);
  if (visible !== null && !visible.includes(patientId)) {
    throw new HttpError(403, "This patient is not under your care");
  }
}

/** Doctors act in their own name. Administrators may choose any doctor. */
export function ensureOwnDoctorId(user, doctorId) {
  if (!isAdmin(user) && doctorId !== user.doctor_id) {
    throw new HttpError(403, "You can only do this for your own work");
  }
}

// ---------------------------------------------------------------------
// Helpers for documents and for searching
// ---------------------------------------------------------------------
/** The _id of a document is an ObjectId. A web address contains it as text. */
export function toObjectId(text) {
  if (!/^[0-9a-f]{24}$/i.test(text)) throw new HttpError(404, "Document not found");
  return new ObjectId(text);
}

export function ensureFound(document) {
  if (!document) throw new HttpError(404, "Document not found");
  return document;
}

export const withoutNulls = (object) =>
  Object.fromEntries(Object.entries(object).filter(([, value]) => value !== null && value !== undefined));

/** Pattern for ILIKE. % and _ typed by a user are treated as ordinary characters. */
export const toLikePattern = (search) => (search ? `%${search.replace(/[\\%_]/g, "\\$&")}%` : null);

/**
 * Filter for a search in MongoDB. It is hybrid: patients are found by name,
 * number, phone or email in PostgreSQL, and other text inside MongoDB.
 */
export async function searchFilter(search, fields) {
  const patients = await query(
    `SELECT patient_id
     FROM patients
     WHERE full_name ILIKE $1
        OR patient_number::text LIKE $1
        OR phone ILIKE $1
        OR email ILIKE $1`,
    [toLikePattern(search)]
  );
  const text = { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
  return {
    $or: [
      { patient_id: { $in: patients.map((row) => row.patient_id) } },
      ...fields.map((field) => ({ [field]: text })),
    ],
  };
}

/** Keep only what this user may see and what they searched for. */
export async function documentFilter(user, { patient_id, doctor_id, status, search }, searchFields) {
  const conditions = [];
  const visible = await visiblePatientIds(user);
  if (visible !== null) conditions.push({ patient_id: { $in: visible } });
  if (patient_id) conditions.push({ patient_id });
  if (doctor_id) conditions.push({ doctor_id });
  if (status) conditions.push({ status });
  if (search) conditions.push(await searchFilter(search, searchFields));
  return conditions.length > 1 ? { $and: conditions } : conditions[0] ?? {};
}

/**
 * Join MongoDB documents with names from PostgreSQL.
 *
 * All names are fetched with one query for patients and one for doctors,
 * instead of one query for each document.
 */
export async function addNames(documents) {
  return documents.length ? documents.map(await nameAdder(documents)) : [];
}

/** Load the names for these documents, and return a function that adds them to one document. */
async function nameAdder(documents) {
  const patientIds = [...new Set(documents.map((document) => document.patient_id))];
  const doctorIds = [...new Set(documents.map((document) => document.doctor_id).filter(Boolean))];

  const patients = await query(
    `SELECT patient_id, full_name, patient_number
     FROM patients
     WHERE patient_id = ANY($1::uuid[])`,
    [patientIds]
  );
  const doctors = doctorIds.length === 0 ? [] : await query(
    `SELECT doc.doctor_id, s.full_name
     FROM doctors doc
     JOIN staff s ON s.staff_id = doc.staff_id
     WHERE doc.doctor_id = ANY($1::uuid[])`,
    [doctorIds]
  );
  const patientById = new Map(patients.map((row) => [row.patient_id, row]));
  const doctorById = new Map(doctors.map((row) => [row.doctor_id, row]));

  return ({ _id, ...document }) => ({
    id: _id,
    ...document,
    patient_name: patientById.get(document.patient_id)?.full_name ?? null,
    patient_number: patientById.get(document.patient_id)?.patient_number ?? null,
    doctor_name: doctorById.get(document.doctor_id)?.full_name ?? null,
  });
}

// ---------------------------------------------------------------------
// Full profile: one answer from both databases
// ---------------------------------------------------------------------
export async function getFullProfile(user, patientId) {
  // Step 1. PostgreSQL: personal details, appointments and bills
  const patient = await ensurePatient(patientId);
  await ensureCanViewPatient(user, patientId);
  const appointments = await query(
    `SELECT a.appointment_id, a.patient_id, a.doctor_id, a.scheduled_at,
            a.duration_minutes, a.reason, a.status,
            p.full_name AS patient_name, p.patient_number,
            s.full_name AS doctor_name, d.name AS department_name
     FROM appointments a
     JOIN patients p         ON p.patient_id = a.patient_id
     JOIN doctors doc        ON doc.doctor_id = a.doctor_id
     JOIN staff s            ON s.staff_id = doc.staff_id
     LEFT JOIN departments d ON d.department_id = s.department_id
     WHERE a.patient_id = $1
     ORDER BY a.scheduled_at DESC`,
    [patientId]
  );
  const billing = isAdmin(user) ? await getPatientBilling(patientId) : null;

  // Steps 2 to 5. MongoDB: every document that stores this patient's UUID
  const records = await db.medical_records
    .find({ patient_id: patientId }).sort({ visit_date: -1 }).toArray();
  const medicines = await db.prescriptions
    .find({ patient_id: patientId }).sort({ issued_at: -1 }).toArray();
  const reports = await db.lab_reports
    .find({ patient_id: patientId }).sort({ ordered_at: -1 }).toArray();
  const activity = await db.patient_activity
    .find({ patient_id: patientId }).sort({ created_at: -1 }).limit(50).toArray();

  // Step 6. Combine everything into one response
  const withNames = await nameAdder([...records, ...medicines, ...reports, ...activity]);
  return {
    patient,
    appointments,
    billing,
    medical_records: records.map(withNames),
    prescriptions: medicines.map(withNames),
    lab_reports: reports.map(withNames),
    activity: activity.map(withNames),
  };
}

async function getPatientBilling(patientId) {
  const { items: invoices } = toPage(await findInvoices({ patient_id: patientId }));
  // Payments are totalled in a subquery. Joining them directly would count an
  // invoice once for each of its payments.
  const [totals] = await query(
    `SELECT COALESCE(SUM(i.amount), 0)                                  AS total_invoiced,
            COALESCE(SUM(paid.total), 0)                                AS total_paid,
            COALESCE(SUM(i.amount), 0) - COALESCE(SUM(paid.total), 0)   AS outstanding
     FROM invoices i
     LEFT JOIN (
         SELECT invoice_id, SUM(amount) AS total
         FROM payments
         GROUP BY invoice_id
     ) paid ON paid.invoice_id = i.invoice_id
     WHERE i.patient_id = $1`,
    [patientId]
  );
  return { ...totals, invoices };
}

// ---------------------------------------------------------------------
// Writing to both databases
// ---------------------------------------------------------------------
/**
 * Add one line to the patient's timeline in MongoDB.
 *
 * The timeline is a convenience. If writing it fails, the main operation has
 * already succeeded, so the error is logged and not shown to the user.
 */
export async function logActivity(patientId, user, activityType, description, details = {}) {
  try {
    await db.patient_activity.insertOne({
      patient_id: patientId,
      activity_type: activityType,
      description,
      actor: { staff_id: user.staff_id, name: user.full_name, role: user.role },
      details,
      created_at: new Date(),
    });
  } catch (error) {
    console.error("Could not write to patient_activity:", error.message);
  }
}

/**
 * Save a consultation in MongoDB and complete its appointment in PostgreSQL.
 *
 * A PostgreSQL transaction cannot include MongoDB. If the second write fails,
 * the first one is undone by deleting the document (a compensating action).
 */
export async function createMedicalRecord(user, data) {
  await ensurePatient(data.patient_id);
  await ensureDoctor(data.doctor_id);
  ensureOwnDoctorId(user, data.doctor_id);
  await ensureCanViewPatient(user, data.patient_id);

  if (data.appointment_id) {
    const [appointment] = await query(
      `SELECT appointment_id
       FROM appointments
       WHERE appointment_id = $1 AND patient_id = $2 AND doctor_id = $3`,
      [data.appointment_id, data.patient_id, data.doctor_id]
    );
    if (!appointment) throw new HttpError(409, "The appointment belongs to another patient or doctor");
  }

  const document = {
    ...withoutNulls(data),
    vitals: withoutNulls(data.vitals),
    created_at: new Date(),
  };
  const { insertedId } = await db.medical_records.insertOne(document);

  if (data.appointment_id) {
    try {
      await query("UPDATE appointments SET status = 'COMPLETED' WHERE appointment_id = $1", [data.appointment_id]);
    } catch (error) {
      await db.medical_records.deleteOne({ _id: insertedId });
      throw error;
    }
  }

  await logActivity(
    data.patient_id, user, "MEDICAL_RECORD_CREATED",
    `Consultation recorded: ${data.diagnosis}`, { diagnosis: data.diagnosis }
  );
  return document;
}

/**
 * Delete a patient from both databases.
 *
 * The SQL DELETE runs first, inside a transaction. If the patient has invoices,
 * PostgreSQL refuses here and MongoDB is not touched. Only when that worked are
 * the documents removed and the transaction committed.
 */
export async function deletePatient(patientId) {
  await ensurePatient(patientId);
  await transaction(async (query) => {
    await query("DELETE FROM patients WHERE patient_id = $1", [patientId]);
    await db.medical_records.deleteMany({ patient_id: patientId });
    await db.prescriptions.deleteMany({ patient_id: patientId });
    await db.lab_reports.deleteMany({ patient_id: patientId });
    await db.patient_activity.deleteMany({ patient_id: patientId });
  });
}

/**
 * Delete an appointment and remove references to it from MongoDB.
 *
 * The medical record itself is kept. Only its appointment_id is removed, just
 * as ON DELETE SET NULL does for invoices inside PostgreSQL.
 */
export async function deleteAppointment(appointmentId) {
  await transaction(async (query) => {
    await query("DELETE FROM appointments WHERE appointment_id = $1", [appointmentId]);
    await db.medical_records.updateMany(
      { appointment_id: appointmentId }, { $unset: { appointment_id: "" } }
    );
  });
}

/** Delete a record. Its prescriptions stay, but no longer refer to it. */
export async function deleteMedicalRecord(recordId) {
  await db.prescriptions.updateMany(
    { medical_record_id: recordId }, { $unset: { medical_record_id: "" } }
  );
  await db.medical_records.deleteOne({ _id: recordId });
}

/**
 * Delete a doctor who is not referenced anywhere.
 *
 * PostgreSQL protects appointments with ON DELETE RESTRICT. References from
 * MongoDB have to be checked here.
 */
export async function deleteDoctor(doctorId) {
  const doctor = await ensureDoctor(doctorId);
  const document =
    (await db.medical_records.findOne({ doctor_id: doctorId }))
    ?? (await db.prescriptions.findOne({ doctor_id: doctorId }))
    ?? (await db.lab_reports.findOne({ doctor_id: doctorId }));
  if (document) {
    throw new HttpError(
      409, "This doctor has medical documents and cannot be deleted. Deactivate the account instead."
    );
  }
  // Deleting the staff row also deletes the doctors row (ON DELETE CASCADE).
  await query("DELETE FROM staff WHERE staff_id = $1", [doctor.staff_id]);
}
