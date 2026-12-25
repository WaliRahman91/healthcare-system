// Prepares both databases and creates the first administrator.
//
//   node setup_database.js              tables, collections, sample data, admin
//   node setup_database.js --no-sample  the same without sample data
//   node setup_database.js --password   only set a password for one account
//
// Passwords are typed in and never shown. Only their bcrypt hash is stored.
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { fileURLToPath, pathToFileURL } from "node:url";
import mongoose from "mongoose";
import pg from "pg";

import { DATABASE_URL, MONGO_DB_NAME, MONGO_URI } from "./config.js";
import { hashPassword, passwordProblem } from "./utils/security.js";

const SCRIPTS = new URL("../database/", import.meta.url);
const databaseName = decodeURIComponent(new URL(DATABASE_URL).pathname.slice(1));

function stop(message) {
  console.error(message);
  process.exit(1);
}

// ------------------------------------------------------------- databases
async function withPostgres(work, database = databaseName) {
  const url = new URL(DATABASE_URL);
  url.pathname = `/${encodeURIComponent(database)}`;
  const client = new pg.Client({ connectionString: url.href });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

export async function createDatabaseIfMissing() {
  await withPostgres(async (client) => {
    const { rows } = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [databaseName]);
    if (rows.length > 0) return;
    await client.query(`CREATE DATABASE ${pg.escapeIdentifier(databaseName)} ENCODING 'UTF8' TEMPLATE template0`);
    console.log(`PostgreSQL: created database ${databaseName}`);
  }, "postgres").catch((error) =>
    stop(`Could not connect to PostgreSQL. Check DATABASE_URL in .env.\n${error.message || error.code}`));
}

async function hasExistingData() {
  const tables = await withPostgres((client) => client.query("SELECT to_regclass('public.patients') AS name"));
  const collections = await mongoose.connection.db.listCollections().toArray();
  return tables.rows[0].name !== null || collections.length > 0;
}

export async function runSql(filename) {
  const script = await readFile(new URL(`sql/${filename}`, SCRIPTS), "utf8");
  await withPostgres(async (client) => {
    await client.query("BEGIN");
    await client.query(script); // an error ends the connection, which undoes everything
    await client.query("COMMIT");
  });
  console.log(`PostgreSQL: ran ${filename}`);
}

/** Run a .js script with mongosh, the MongoDB Shell. */
export function runMongo(filename) {
  // The scripts use "db", so the shell has to start in the right database.
  const [server, options] = MONGO_URI.split("?");
  const uri = `${server.replace(/\/$/, "")}/${MONGO_DB_NAME}${options ? `?${options}` : ""}`;
  const path = fileURLToPath(new URL(`nosql/${filename}`, SCRIPTS));
  const { status } = spawnSync("mongosh", [uri, "--quiet", "--file", path], { stdio: "inherit" });
  if (status !== 0) stop(`${filename} did not finish. See the message above.`);
  console.log(`MongoDB: ran ${filename}`);
}

/** Find problems before anything is changed. */
export async function checkRequirements() {
  if (spawnSync("mongosh", ["--version"]).error) {
    stop("mongosh (MongoDB Shell) was not found. See step 1 of README.md.");
  }
  if (/^mongodb(\+srv)?:\/\/[^/]+\/[^?]/.test(MONGO_URI)) {
    stop("Leave the database name out of MONGO_URI. It is set by MONGO_DB_NAME.");
  }
  await mongoose.connect(MONGO_URI, { dbName: MONGO_DB_NAME, serverSelectionTimeoutMS: 5000 })
    .catch(() => stop("MongoDB did not answer. Is it running? (MONGO_URI in .env)"));
}

// ------------------------------------------------------------- questions
let hidden = false;
let terminal;

function openTerminal() {
  // While a password is typed, nothing is written to the screen.
  const output = new Writable({
    write(chunk, encoding, done) {
      if (!hidden) process.stdout.write(chunk, encoding);
      done();
    },
  });
  terminal = createInterface({ input: process.stdin, output, terminal: process.stdin.isTTY });
  terminal.on("SIGINT", () => stop("\nStopped."));
}

const ask = async (question) => (await terminal.question(question)).trim();

async function askHidden(question) {
  process.stdout.write(question);
  hidden = true;
  const answer = await terminal.question("");
  hidden = false;
  process.stdout.write("\n");
  return answer;
}

async function askPassword(label) {
  for (;;) {
    const password = await askHidden(`${label}: `);
    const problem = passwordProblem(password);
    if (problem) console.log(problem);
    else if ((await askHidden("Repeat it: ")) === password) return password;
    else console.log("The two passwords are different. Try again.");
  }
}

// -------------------------------------------------------------- accounts
async function createAdmin() {
  console.log("\nCreate the administrator account");
  const name = (await ask("Full name: ")) || "Administrator";
  let email = (await ask("Email: ")).toLowerCase();
  while (!email.includes("@")) email = (await ask("Please type a valid email: ")).toLowerCase();
  const hash = await hashPassword(await askPassword("Password (at least 8 characters)"));
  await withPostgres((client) => client.query(
    `INSERT INTO staff (full_name, email, job_title, role, password_hash)
     VALUES ($1, $2, 'System Administrator', 'ADMIN', $3)`,
    [name, email, hash]
  ));
  console.log(`Administrator ${email} created.`);
}

async function setSampleDoctorPasswords() {
  console.log("\nThe sample doctors cannot log in until they have a password.");
  const answer = await ask("Choose one password for all sample doctors? [Y/n] ");
  if (answer.toLowerCase() === "n") return;
  const password = await askPassword("Password for the sample doctors");
  await withPostgres(async (client) => {
    const { rows } = await client.query("SELECT staff_id, email FROM staff WHERE role = 'DOCTOR' ORDER BY email");
    for (const doctor of rows) { // a new salt, and so a different hash, for every doctor
      await client.query("UPDATE staff SET password_hash = $2 WHERE staff_id = $1", [
        doctor.staff_id, await hashPassword(password),
      ]);
    }
    console.log(`Done. Example doctor login: ${rows[0].email}`);
  });
}

async function setPassword() {
  const email = (await ask("Email of the account: ")).toLowerCase();
  await withPostgres(async (client) => {
    const { rows } = await client.query("SELECT staff_id FROM staff WHERE email = $1", [email]);
    if (rows.length === 0) stop("No staff member has this email.");
    const hash = await hashPassword(await askPassword("New password"));
    await client.query("UPDATE staff SET password_hash = $2 WHERE staff_id = $1", [rows[0].staff_id, hash]);
  });
  console.log("Password changed.");
}

async function main() {
  const options = process.argv.slice(2);
  const unknown = options.find((option) => !["--no-sample", "--password"].includes(option));
  if (unknown) stop(`Unknown option ${unknown}. Use --no-sample or --password.`);
  if (options.includes("--password")) {
    openTerminal();
    return setPassword();
  }

  const withSample = !options.includes("--no-sample");
  await checkRequirements();
  await createDatabaseIfMissing();
  const existing = await hasExistingData();
  await mongoose.disconnect();
  if (existing) {
    console.log("Setup will DELETE everything in the current healthcare databases and start again.");
    openTerminal();
    if ((await ask('Type "delete" to continue: ')) !== "delete") stop("Nothing was changed.");
    terminal.close();
  }

  await runSql("schema.sql");
  runMongo("collections.js");
  if (withSample) {
    await runSql("sample_data.sql");
    runMongo("sample_data.js");
  }
  openTerminal();
  await createAdmin();
  if (withSample) await setSampleDoctorPasswords();
  console.log("\nSetup is complete.");
}

// Run only when started directly, not when the tests import this file.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main().catch((error) => stop(`Setup stopped: ${error.message || error.code}`));
  terminal?.close();
}
