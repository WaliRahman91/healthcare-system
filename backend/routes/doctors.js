import { Router } from "express";

import { createFilter, query, transaction } from "../database/postgres.js";
import { deleteDoctor, ensureDoctor, toLikePattern } from "../services/hybrid_service.js";
import { requireAdmin, requireUser } from "../utils/auth.js";
import { toPage } from "../utils/pages.js";
import { check, doctorCreate, doctorList, doctorUpdate, idSchema } from "../utils/schemas.js";
import { hashPassword } from "../utils/security.js";
import { ensureDepartment } from "./departments.js";

const router = Router();

router.get("/", requireUser, async (request, response) => {
  const { search, department_id, limit, offset } = check(doctorList, request.query);
  const filter = createFilter();
  if (department_id) filter.add("s.department_id = ?", department_id);
  if (search) {
    filter.add(
      "(s.full_name ILIKE ? OR doc.specialization ILIKE ? OR doc.license_number ILIKE ?)", toLikePattern(search)
    );
  }
  const rows = await query(
    `SELECT doc.doctor_id, doc.staff_id, s.full_name, s.email, s.phone,
            s.department_id, d.name AS department_name, s.is_active,
            doc.specialization, doc.license_number, doc.consultation_fee, doc.years_of_experience,
            COUNT(*) OVER () AS total
     FROM doctors doc
     JOIN staff s            ON s.staff_id = doc.staff_id
     LEFT JOIN departments d ON d.department_id = s.department_id
     ${filter.where()}
     ORDER BY s.full_name
     LIMIT ${filter.value(limit)} OFFSET ${filter.value(offset)}`,
    filter.values
  );
  response.json(toPage(rows));
});

/** Insert into staff and doctors in one transaction: both rows or neither. */
router.post("/", requireAdmin, async (request, response) => {
  const data = check(doctorCreate, request.body);
  await ensureDepartment(data.department_id);
  const passwordHash = await hashPassword(data.password);
  const doctorId = await transaction(async (query) => {
    const [staff] = await query(
      `INSERT INTO staff (full_name, email, phone, department_id, is_active, job_title, role, password_hash)
       VALUES ($1, $2, $3, $4, $5, 'Doctor', 'DOCTOR', $6)
       RETURNING staff_id`,
      [data.full_name, data.email, data.phone, data.department_id, data.is_active, passwordHash]
    );
    const [doctor] = await query(
      `INSERT INTO doctors (staff_id, specialization, license_number, consultation_fee, years_of_experience)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING doctor_id`,
      [staff.staff_id, data.specialization, data.license_number, data.consultation_fee, data.years_of_experience]
    );
    return doctor.doctor_id;
  });
  response.status(201).json(await ensureDoctor(doctorId));
});

router.get("/:id", requireUser, async (request, response) => {
  response.json(await ensureDoctor(check(idSchema, request.params.id)));
});

router.put("/:id", requireAdmin, async (request, response) => {
  const id = check(idSchema, request.params.id);
  const data = check(doctorUpdate, request.body);
  const doctor = await ensureDoctor(id);
  await ensureDepartment(data.department_id);
  await transaction(async (query) => {
    await query(
      `UPDATE staff
       SET full_name = $2, email = $3, phone = $4, department_id = $5, is_active = $6
       WHERE staff_id = $1`,
      [doctor.staff_id, data.full_name, data.email, data.phone, data.department_id, data.is_active]
    );
    await query(
      `UPDATE doctors
       SET specialization = $2, license_number = $3, consultation_fee = $4, years_of_experience = $5
       WHERE doctor_id = $1`,
      [id, data.specialization, data.license_number, data.consultation_fee, data.years_of_experience]
    );
  });
  response.json(await ensureDoctor(id));
});

/** Refused if either database still refers to this doctor. */
router.delete("/:id", requireAdmin, async (request, response) => {
  await deleteDoctor(check(idSchema, request.params.id));
  response.status(204).end();
});

export default router;
