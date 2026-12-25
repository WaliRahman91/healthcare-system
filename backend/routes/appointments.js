import { Router } from "express";

import { createFilter, query } from "../database/postgres.js";
import {
  deleteAppointment, ensureCanViewPatient, ensureDoctor, ensureOwnDoctorId, ensurePatient,
  logActivity, toLikePattern,
} from "../services/hybrid_service.js";
import { isAdmin, requireUser } from "../utils/auth.js";
import { HttpError } from "../utils/errors.js";
import { toPage } from "../utils/pages.js";
import { appointmentInput, appointmentList, check, idSchema, statusInput } from "../utils/schemas.js";

const router = Router();

/** One appointment with the names from four other tables. */
async function getAppointment(appointmentId) {
  const [appointment] = await query(
    `SELECT a.appointment_id, a.patient_id, a.doctor_id, a.scheduled_at,
            a.duration_minutes, a.reason, a.status,
            p.full_name AS patient_name, p.patient_number,
            s.full_name AS doctor_name, d.name AS department_name
     FROM appointments a
     JOIN patients p         ON p.patient_id = a.patient_id
     JOIN doctors doc        ON doc.doctor_id = a.doctor_id
     JOIN staff s            ON s.staff_id = doc.staff_id
     LEFT JOIN departments d ON d.department_id = s.department_id
     WHERE a.appointment_id = $1`,
    [appointmentId]
  );
  if (!appointment) throw new HttpError(404, "Appointment not found");
  return appointment;
}

async function getOwnAppointment(request) {
  const appointment = await getAppointment(check(idSchema, request.params.id));
  ensureOwnDoctorId(request.user, appointment.doctor_id);
  return appointment;
}

async function checkReferences(user, data) {
  await ensurePatient(data.patient_id);
  await ensureDoctor(data.doctor_id);
  ensureOwnDoctorId(user, data.doctor_id);
  await ensureCanViewPatient(user, data.patient_id);
}

/** Doctors only receive their own appointments. */
router.get("/", requireUser, async (request, response) => {
  const { search, status, doctor_id, patient_id, date_from, date_to, order, limit, offset } =
    check(appointmentList, request.query);
  const filter = createFilter();
  if (!isAdmin(request.user)) filter.add("a.doctor_id = ?", request.user.doctor_id);
  if (doctor_id) filter.add("a.doctor_id = ?", doctor_id);
  if (patient_id) filter.add("a.patient_id = ?", patient_id);
  if (status) filter.add("a.status = ?", status);
  if (date_from) filter.add("a.scheduled_at >= ?", date_from);
  if (date_to) filter.add("a.scheduled_at < ?", date_to);
  if (search) {
    filter.add(
      "(p.full_name ILIKE ? OR p.patient_number::text LIKE ? OR p.phone ILIKE ? OR p.email ILIKE ?)",
      toLikePattern(search)
    );
  }
  const rows = await query(
    `SELECT a.appointment_id, a.patient_id, a.doctor_id, a.scheduled_at,
            a.duration_minutes, a.reason, a.status,
            p.full_name AS patient_name, p.patient_number,
            s.full_name AS doctor_name, d.name AS department_name,
            COUNT(*) OVER () AS total
     FROM appointments a
     JOIN patients p         ON p.patient_id = a.patient_id
     JOIN doctors doc        ON doc.doctor_id = a.doctor_id
     JOIN staff s            ON s.staff_id = doc.staff_id
     LEFT JOIN departments d ON d.department_id = s.department_id
     ${filter.where()}
     ORDER BY a.scheduled_at ${order === "asc" ? "ASC" : "DESC"}, a.appointment_id
     LIMIT ${filter.value(limit)} OFFSET ${filter.value(offset)}`,
    filter.values
  );
  response.json(toPage(rows));
});

router.post("/", requireUser, async (request, response) => {
  const data = check(appointmentInput, request.body);
  await checkReferences(request.user, data);
  const [{ appointment_id }] = await query(
    `INSERT INTO appointments (patient_id, doctor_id, scheduled_at, duration_minutes, reason, status)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING appointment_id`,
    [data.patient_id, data.doctor_id, data.scheduled_at, data.duration_minutes, data.reason, data.status]
  );
  const appointment = await getAppointment(appointment_id);
  await logActivity(
    data.patient_id, request.user, "APPOINTMENT_BOOKED",
    `Appointment booked with ${appointment.doctor_name}`,
    { scheduled_at: data.scheduled_at, reason: data.reason }
  );
  response.status(201).json(appointment);
});

router.get("/:id", requireUser, async (request, response) => {
  response.json(await getOwnAppointment(request));
});

router.put("/:id", requireUser, async (request, response) => {
  const data = check(appointmentInput, request.body);
  const { appointment_id } = await getOwnAppointment(request);
  await checkReferences(request.user, data);
  await query(
    `UPDATE appointments
     SET patient_id = $2, doctor_id = $3, scheduled_at = $4, duration_minutes = $5, reason = $6, status = $7
     WHERE appointment_id = $1`,
    [appointment_id, data.patient_id, data.doctor_id, data.scheduled_at, data.duration_minutes,
      data.reason, data.status]
  );
  response.json(await getAppointment(appointment_id));
});

router.patch("/:id/status", requireUser, async (request, response) => {
  const { status } = check(statusInput, request.body);
  const appointment = await getOwnAppointment(request);
  if (appointment.status !== status) {
    await query("UPDATE appointments SET status = $2 WHERE appointment_id = $1", [appointment.appointment_id, status]);
    await logActivity(
      appointment.patient_id, request.user, "APPOINTMENT_STATUS_CHANGED",
      `Appointment changed to ${status.replace("_", " ").toLowerCase()}`,
      { previous_status: appointment.status, new_status: status }
    );
  }
  response.json({ ...appointment, status });
});

router.delete("/:id", requireUser, async (request, response) => {
  const { appointment_id } = await getOwnAppointment(request);
  await deleteAppointment(appointment_id);
  response.status(204).end();
});

export default router;
