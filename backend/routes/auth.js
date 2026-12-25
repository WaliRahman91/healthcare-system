import { Router } from "express";

import { query } from "../database/postgres.js";
import { mayLogIn, requireUser, toUser } from "../utils/auth.js";
import { HttpError } from "../utils/errors.js";
import { check, loginInput } from "../utils/schemas.js";
import { createAccessToken, verifyPassword } from "../utils/security.js";

const router = Router();

/** Check email and password, then return a signed token. */
router.post("/login", async (request, response) => {
  const data = check(loginInput, request.body);
  const [staff] = await query(
    `SELECT s.staff_id, s.full_name, s.email, s.role, s.is_active, s.password_hash, doc.doctor_id
     FROM staff s
     LEFT JOIN doctors doc ON doc.staff_id = s.staff_id
     WHERE s.email = $1`,
    [data.email.trim().toLowerCase()]
  );
  const passwordOk = await verifyPassword(data.password, staff?.password_hash);
  if (!passwordOk || !mayLogIn(staff)) {
    // The same answer for every cause, so it gives nothing away.
    throw new HttpError(401, "Incorrect email or password");
  }
  response.json({
    access_token: createAccessToken(staff.staff_id, staff.role),
    token_type: "bearer",
    user: toUser(staff),
  });
});

/** Return the logged-in user. The frontend calls this after a page reload. */
router.get("/me", requireUser, (request, response) => {
  response.json(request.user);
});

export default router;
