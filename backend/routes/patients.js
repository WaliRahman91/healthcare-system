import { Router } from "express";

import { createFilter, query } from "../database/postgres.js";
import {
  deletePatient, ensureCanViewPatient, ensurePatient, getFullProfile, logActivity, toLikePattern,
  visiblePatientIds,
} from "../services/hybrid_service.js";
import { requireAdmin, requireUser } from "../utils/auth.js";
import { toPage } from "../utils/pages.js";
import { check, idSchema, patientInput, patientList } from "../utils/schemas.js";

const router = Router();

/** All patients for an administrator, own patients for a doctor. */
router.get("/", requireUser, async (request, response) => {
  const { search, limit, offset } = check(patientList, request.query);
  const visible = await visiblePatientIds(request.user);
  const filter = createFilter();
  if (visible !== null) filter.add("patient_id = ANY(?::uuid[])", visible);
  if (search) {
    filter.add(
      "(full_name ILIKE ? OR patient_number::text LIKE ? OR phone ILIKE ? OR email ILIKE ?)", toLikePattern(search)
    );
  }
  const rows = await query(
    `SELECT *, COUNT(*) OVER () AS total
     FROM patients
     ${filter.where()}
     ORDER BY full_name, patient_number
     LIMIT ${filter.value(limit)} OFFSET ${filter.value(offset)}`,
    filter.values
  );
  response.json(toPage(rows));
});

router.post("/", requireAdmin, async (request, response) => {
  const data = check(patientInput, request.body);
  const [patient] = await query(
    `INSERT INTO patients (full_name, date_of_birth, gender, blood_group, phone, email, address,
                           emergency_contact_name, emergency_contact_phone)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING *`,
    [data.full_name, data.date_of_birth, data.gender, data.blood_group, data.phone, data.email,
      data.address, data.emergency_contact_name, data.emergency_contact_phone]
  );
  await logActivity(patient.patient_id, request.user, "PATIENT_REGISTERED", "Patient registered");
  response.status(201).json(patient);
});

router.get("/:id", requireUser, async (request, response) => {
  const id = check(idSchema, request.params.id);
  const patient = await ensurePatient(id);
  await ensureCanViewPatient(request.user, id);
  response.json(patient);
});

/** Hybrid endpoint: personal data from PostgreSQL, medical data from MongoDB. */
router.get("/:id/full-profile", requireUser, async (request, response) => {
  response.json(await getFullProfile(request.user, check(idSchema, request.params.id)));
});

router.put("/:id", requireAdmin, async (request, response) => {
  const id = check(idSchema, request.params.id);
  const data = check(patientInput, request.body);
  const before = await ensurePatient(id);
  const [patient] = await query(
    `UPDATE patients
     SET full_name = $2, date_of_birth = $3, gender = $4, blood_group = $5, phone = $6, email = $7,
         address = $8, emergency_contact_name = $9, emergency_contact_phone = $10
     WHERE patient_id = $1
     RETURNING *`,
    [id, data.full_name, data.date_of_birth, data.gender, data.blood_group, data.phone, data.email,
      data.address, data.emergency_contact_name, data.emergency_contact_phone]
  );
  const changed = Object.keys(data).filter((field) => data[field] !== before[field]);
  if (changed.length > 0) {
    await logActivity(id, request.user, "PATIENT_UPDATED", "Personal details updated", { changed_fields: changed });
  }
  response.json(patient);
});

/** Remove the patient from both databases. Refused if there are invoices. */
router.delete("/:id", requireAdmin, async (request, response) => {
  await deletePatient(check(idSchema, request.params.id));
  response.status(204).end();
});

export default router;
