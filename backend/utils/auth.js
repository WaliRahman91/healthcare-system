// Who is calling (authentication) and what they may do (authorization).
import { query } from "../database/postgres.js";
import { HttpError } from "./errors.js";
import { decodeAccessToken } from "./security.js";

const UUID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** The user in the form that the routes and the website need. */
export const toUser = (staff) => ({
  staff_id: staff.staff_id,
  doctor_id: staff.doctor_id,
  full_name: staff.full_name,
  email: staff.email,
  role: staff.role,
});

export function mayLogIn(staff) {
  if (!staff || !staff.is_active) return false;
  return staff.role === "ADMIN" || (staff.role === "DOCTOR" && staff.doctor_id !== null);
}

function readStaffId(request) {
  const [scheme, token] = (request.get("Authorization") ?? "").split(" ");
  if (scheme.toLowerCase() !== "bearer" || !token) return null;
  try {
    const { sub } = decodeAccessToken(token);
    return UUID_PATTERN.test(sub) ? sub : null;
  } catch {
    return null; // forged, changed or expired
  }
}

/** Step 1, authentication: who is calling? */
export async function requireUser(request, response, next) {
  const staffId = readStaffId(request);
  // The role is read from the database and not trusted from the token, so a
  // deactivated account stops working at once.
  const [staff] = staffId
    ? await query(
        `SELECT s.staff_id, s.full_name, s.email, s.role, s.is_active, doc.doctor_id
         FROM staff s
         LEFT JOIN doctors doc ON doc.staff_id = s.staff_id
         WHERE s.staff_id = $1`,
        [staffId]
      )
    : [];
  if (!mayLogIn(staff)) throw new HttpError(401, "Please log in again");
  request.user = toUser(staff);
  next();
}

/** Step 2, authorization: is this role allowed to do it? */
export const requireAdmin = [
  requireUser,
  (request, response, next) => {
    if (!isAdmin(request.user)) throw new HttpError(403, "Only an administrator can do this");
    next();
  },
];

export const isAdmin = (user) => user.role === "ADMIN";
