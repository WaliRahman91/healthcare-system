// Password hashing (bcrypt) and login tokens (JWT).
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

import { JWT_EXPIRE_MINUTES, JWT_SECRET } from "../config.js";

/** Returns a sentence that explains the problem, or null if the password is fine. */
export function passwordProblem(password) {
  if (password.length < 8) return "The password must have at least 8 characters";
  if (Buffer.byteLength(password) > 72) return "The password is too long (bcrypt accepts at most 72 bytes)";
  return null;
}

/** bcrypt adds a random salt, so equal passwords get different hashes. */
export const hashPassword = (password) => bcrypt.hash(password, 12);

// Compared against when an account does not exist, so that the answer takes
// equally long and does not reveal which email addresses are registered.
const UNUSED_HASH = await hashPassword("no account has this password");

export async function verifyPassword(password, passwordHash) {
  if (Buffer.byteLength(password) > 72) return false;
  const matches = await bcrypt.compare(password, passwordHash ?? UNUSED_HASH);
  return matches && Boolean(passwordHash);
}

export function createAccessToken(staffId, role) {
  return jwt.sign({ role }, JWT_SECRET, {
    subject: staffId, algorithm: "HS256", expiresIn: `${JWT_EXPIRE_MINUTES}m`,
  });
}

/** Check signature and expiry. Throws an error if either is wrong. */
export const decodeAccessToken = (token) => jwt.verify(token, JWT_SECRET, { algorithms: ["HS256"] });
