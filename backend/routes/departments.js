import { Router } from "express";

import { query } from "../database/postgres.js";
import { requireAdmin, requireUser } from "../utils/auth.js";
import { HttpError } from "../utils/errors.js";
import { check, departmentInput, idSchema } from "../utils/schemas.js";

const router = Router();

export async function ensureDepartment(departmentId) {
  const [department] = await query("SELECT * FROM departments WHERE department_id = $1", [departmentId]);
  if (!department) throw new HttpError(404, "Department not found");
  return department;
}

/** Departments with their number of staff and doctors (LEFT JOIN + GROUP BY). */
router.get("/", requireUser, async (request, response) => {
  const rows = await query(
    `SELECT d.department_id, d.name, d.location, d.phone, d.description,
            COUNT(s.staff_id)    AS staff_count,
            COUNT(doc.doctor_id) AS doctor_count
     FROM departments d
     LEFT JOIN staff s     ON s.department_id = d.department_id
     LEFT JOIN doctors doc ON doc.staff_id = s.staff_id
     GROUP BY d.department_id
     ORDER BY d.name`
  );
  response.json({ items: rows, total: rows.length });
});

router.post("/", requireAdmin, async (request, response) => {
  const data = check(departmentInput, request.body);
  const [department] = await query(
    `INSERT INTO departments (name, location, phone, description)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
    [data.name, data.location, data.phone, data.description]
  );
  response.status(201).json(department);
});

router.get("/:id/staff", requireAdmin, async (request, response) => {
  const id = check(idSchema, request.params.id);
  await ensureDepartment(id);
  const rows = await query(
    `SELECT staff_id, full_name, job_title, email, phone, is_active
     FROM staff
     WHERE department_id = $1
     ORDER BY job_title, full_name`,
    [id]
  );
  response.json({ items: rows, total: rows.length });
});

router.put("/:id", requireAdmin, async (request, response) => {
  const id = check(idSchema, request.params.id);
  const data = check(departmentInput, request.body);
  await ensureDepartment(id);
  const [department] = await query(
    `UPDATE departments
     SET name = $2, location = $3, phone = $4, description = $5
     WHERE department_id = $1
     RETURNING *`,
    [id, data.name, data.location, data.phone, data.description]
  );
  response.json(department);
});

/** Refused by PostgreSQL (ON DELETE RESTRICT) while staff belong to it. */
router.delete("/:id", requireAdmin, async (request, response) => {
  const id = check(idSchema, request.params.id);
  await ensureDepartment(id);
  await query("DELETE FROM departments WHERE department_id = $1", [id]);
  response.status(204).end();
});

export default router;
