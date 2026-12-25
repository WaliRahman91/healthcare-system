// Reads settings from backend/.env so that no secret is written in the code.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const envFile = fileURLToPath(new URL(".env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

function required(name) {
  const value = (process.env[name] ?? "").trim();
  if (!value) throw new Error(`${name} is missing. Copy .env.example to .env and set it.`);
  return value;
}

// An .env file from the earlier Python version says "postgresql+psycopg://".
export const DATABASE_URL = required("DATABASE_URL").replace("postgresql+psycopg://", "postgresql://");
export const MONGO_URI = required("MONGO_URI");
export const MONGO_DB_NAME = required("MONGO_DB_NAME");

export const JWT_SECRET = required("JWT_SECRET");
if (JWT_SECRET.length < 32) throw new Error("JWT_SECRET must have at least 32 characters.");
export const JWT_EXPIRE_MINUTES = Number(process.env.JWT_EXPIRE_MINUTES || 240);

export const CORS_ORIGINS = (process.env.CORS_ORIGINS || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

// Prints every SQL and MongoDB query in the backend window.
export const SHOW_QUERIES = process.env.SHOW_QUERIES !== "false";
export const PORT = Number(process.env.PORT || 8000);
