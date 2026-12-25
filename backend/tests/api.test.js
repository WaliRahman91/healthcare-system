// The tests use real databases named healthcare_test, never your own data.
// Run from the backend folder:  npm test
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import jwt from "jsonwebtoken";

// Point the application at the test databases before it is loaded.
const TEST_DATABASE = "healthcare_test";
process.loadEnvFile(fileURLToPath(new URL("../.env", import.meta.url)));
process.env.DATABASE_URL = process.env.DATABASE_URL.replace(/\/[^/?]+(\?.*)?$/, `/${TEST_DATABASE}$1`);
process.env.MONGO_DB_NAME = TEST_DATABASE;
process.env.SHOW_QUERIES = "false";

const setup = await import("../setup_database.js");
const { default: app } = await import("../app.js");
const { JWT_SECRET } = await import("../config.js");
const { closeMongo, connectMongo, db, ObjectId } = await import("../database/mongo.js");
const { pool, query } = await import("../database/postgres.js");
const { fillInValues, toShellText } = await import("../database/query_log.js");
const { hashPassword } = await import("../utils/security.js");

const ADMIN_EMAIL = "test.admin@hospital.example";
const PASSWORD = randomBytes(9).toString("base64url");

const id = (letter, number) => `${letter}0000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
const DOCTOR_1 = id("d", 1); // Dr. Amina Yusuf
const SARA = id("a", 1); // a patient of doctor 1
const PETER = id("a", 14); // not a patient of doctor 1

let server;
let address;
let admin;
let doctor;

before(async () => {
  const [{ current_database: name }] = await setup.checkRequirements()
    .then(closeMongo)
    .then(setup.createDatabaseIfMissing)
    .then(() => query("SELECT current_database()"));
  assert.equal(name, TEST_DATABASE); // never touch the real data
  await setup.runSql("schema.sql");
  setup.runMongo("collections.js");
  await setup.runSql("sample_data.sql");
  setup.runMongo("sample_data.js");
  await query(
    `INSERT INTO staff (full_name, email, job_title, role, password_hash)
     VALUES ('Test Admin', $1, 'Administrator', 'ADMIN', $2)`,
    [ADMIN_EMAIL, await hashPassword(PASSWORD)]
  );
  for (const { staff_id } of await query("SELECT staff_id FROM staff WHERE role = 'DOCTOR'")) {
    await query("UPDATE staff SET password_hash = $2 WHERE staff_id = $1", [staff_id, await hashPassword(PASSWORD)]);
  }
  await connectMongo();
  await new Promise((resolve) => { server = app.listen(0, "127.0.0.1", resolve); });
  address = `http://127.0.0.1:${server.address().port}/api`;
  admin = await logIn(ADMIN_EMAIL);
  doctor = await logIn("amina.yusuf@hospital.example");
});

after(async () => {
  server?.closeAllConnections();
  server?.close();
  await pool.end();
  await closeMongo();
});

// ------------------------------------------------------------------- helpers
async function send(method, path, token, body) {
  const response = await fetch(`${address}/${path}`, {
    method,
    headers: {
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(body && { "Content-Type": "application/json" }),
    },
    body: body && JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, data: text ? JSON.parse(text) : null };
}

/** Send a request, check its status and return the answer. */
async function expect(status, method, path, token, body) {
  const answer = await send(method, path, token, body);
  assert.equal(answer.status, status, `${method} ${path}: ${JSON.stringify(answer.data)}`);
  return answer.data;
}

async function logIn(email) {
  const { access_token: token } = await expect(200, "POST", "auth/login", null, { email, password: PASSWORD });
  return token;
}

/** A date some days from now, at a full hour (UTC). */
function at(days, hour = 8) {
  const date = new Date(Date.now() + days * 86_400_000);
  date.setUTCHours(hour, 0, 0, 0);
  return date.toISOString();
}

const book = (status, token, patient_id, when, doctor_id = DOCTOR_1) =>
  expect(status, "POST", "appointments", token, { patient_id, doctor_id, scheduled_at: when, reason: "Test" });

const newPatient = () => expect(201, "POST", "patients", admin, {
  full_name: "Test Patient", date_of_birth: "1990-05-01", gender: "Other", phone: "555-9000",
});

const newRecord = (status, token, fields) => expect(status, "POST", "medical-records", token, {
  patient_id: SARA, doctor_id: DOCTOR_1, visit_date: at(0), diagnosis: "Test diagnosis", ...fields,
});

const TESTAMOL = { name: "Testamol", dosage: "5 mg", frequency: "Once a day" };
const sum = (rows, field) => rows.reduce((total, row) => total + row[field], 0);

// ------------------------------------------------------------ authentication
test("login rejects a wrong password and staff without a login", async () => {
  await expect(401, "POST", "auth/login", null, { email: "amina.yusuf@hospital.example", password: "wrong" });
  await expect(401, "POST", "auth/login", null, { email: "omar.haddad@hospital.example", password: "" });
  await expect(401, "POST", "auth/login", null, { email: "nobody@hospital.example", password: PASSWORD });
});

test("login is safe from SQL injection", async () => {
  await expect(401, "POST", "auth/login", null, { email: "' OR 1=1 --", password: "x" });
  assert.equal((await expect(200, "GET", `patients?search=${encodeURIComponent("' OR 1=1 --")}`, admin)).total, 0);
});

test("passwords are stored as hashes", async () => {
  const rows = await query("SELECT password_hash FROM staff WHERE password_hash IS NOT NULL");
  assert.equal(rows.length, 9);
  assert.ok(rows.every((row) => row.password_hash.startsWith("$2b$")));
  assert.equal(new Set(rows.map((row) => row.password_hash)).size, 9); // equal passwords, different salts
});

test("every endpoint needs a token", async () => {
  for (const path of ["patients", "doctors", "departments", "appointments", "medical-records", "prescriptions",
    "lab-reports", "patient-activity", "invoices", "analytics", "analytics/dashboard", "auth/me"]) {
    await expect(401, "GET", path);
  }
});

test("expired and forged tokens are rejected", async () => {
  const { staff_id: subject } = await expect(200, "GET", "auth/me", admin);
  const valid = jwt.sign({}, JWT_SECRET, { subject, expiresIn: 60 });
  const expired = jwt.sign({}, JWT_SECRET, { subject, expiresIn: -60 });
  const forged = jwt.sign({}, "x".repeat(40), { subject, expiresIn: 60 });
  const unsigned = jwt.sign({}, null, { subject, expiresIn: 60, algorithm: "none" });
  await expect(200, "GET", "auth/me", valid);
  for (const token of [expired, forged, unsigned, "nonsense"]) await expect(401, "GET", "auth/me", token);
});

test("a deactivated doctor loses access at once", async () => {
  const path = `doctors/${id("d", 8)}`;
  const { doctor_id, staff_id, department_name, ...fields } = await expect(200, "GET", path, admin);
  const token = await logIn(fields.email);
  await expect(200, "PUT", path, admin, { ...fields, is_active: false });
  await expect(401, "GET", "auth/me", token);
  await expect(200, "PUT", path, admin, { ...fields, is_active: true });
});

// ------------------------------------------------------------- authorization
test("a doctor cannot use the functions of an administrator", async () => {
  for (const [method, path, body] of [
    ["POST", "patients", { full_name: "X", date_of_birth: "2000-01-01", gender: "Male", phone: "12345" }],
    ["DELETE", `patients/${SARA}`],
    ["DELETE", `doctors/${DOCTOR_1}`],
    ["POST", "departments", { name: "X", location: "Y" }],
    ["GET", "invoices"],
    ["GET", "analytics"],
    ["POST", "lab-reports", { patient_id: SARA, doctor_id: DOCTOR_1, test_name: "X" }],
  ]) {
    await expect(403, method, path, doctor, body);
  }
});

test("a doctor sees only their own patients", async () => {
  const { items } = await expect(200, "GET", "patients", doctor);
  const names = items.map((row) => row.full_name);
  assert.ok(names.includes("Sara Ahmed") && !names.includes("Peter Novak"));
  await expect(403, "GET", `patients/${PETER}/full-profile`, doctor);
  for (const path of ["medical-records", "prescriptions", "lab-reports"]) {
    const { items: documents } = await expect(200, "GET", `${path}?limit=500`, doctor);
    assert.ok(documents.length > 0 && documents.every((row) => names.includes(row.patient_name)));
  }
});

test("a doctor cannot act for another doctor", async () => {
  await book(403, doctor, SARA, at(100), id("d", 2));
  const own = await db.prescriptions.findOne({ doctor_id: DOCTOR_1 });
  await expect(200, "GET", `prescriptions/${own._id}`, doctor);
  const foreign = await db.prescriptions.findOne({ doctor_id: id("d", 3) });
  await expect(403, "GET", `prescriptions/${foreign._id}`, doctor);
  await expect(403, "DELETE", `prescriptions/${foreign._id}`, doctor);
});

// ----------------------------------------------------------- PostgreSQL CRUD
test("patients: create, read, update, delete", async () => {
  const patient = await newPatient();
  const path = `patients/${patient.patient_id}`;
  assert.ok(patient.patient_number > 1020);
  assert.equal(patient.date_of_birth, "1990-05-01");
  const changed = await expect(200, "PUT", path, admin, {
    full_name: "Test Patient", date_of_birth: "1990-05-01", gender: "Other", phone: "555-9001",
  });
  assert.equal(changed.phone, "555-9001");
  assert.equal((await expect(200, "GET", `patients?search=${patient.patient_number}`, admin)).total, 1);
  const entry = await db.patient_activity.findOne({ patient_id: patient.patient_id, activity_type: "PATIENT_UPDATED" });
  assert.deepEqual(entry.details.changed_fields, ["phone"]);
  await expect(204, "DELETE", path, admin);
  await expect(404, "GET", path, admin);
});

test("wrong input gets a readable message", async () => {
  const { detail } = await expect(422, "POST", "patients", admin, {
    full_name: " ", date_of_birth: "2999-01-01", gender: "Male", phone: "12345", nickname: "X",
  });
  assert.match(detail, /full name: must not be empty/);
  assert.match(detail, /date of birth: Date of birth must be between 1900 and today/);
  assert.match(detail, /nickname/);
  assert.match((await expect(422, "POST", "departments", admin, { name: "X" })).detail, /location: is required/);
  await expect(422, "GET", "patients/not-an-id", admin);
  await expect(422, "GET", "patients?limit=0", admin);
});

test("% and .* in a search are ordinary text", async () => {
  assert.equal((await expect(200, "GET", "patients?search=%25", admin)).total, 0);
  assert.equal((await expect(200, "GET", "medical-records?search=.*", admin)).total, 0);
});

test("lists are divided into pages", async () => {
  const all = await expect(200, "GET", "patients?limit=500", admin);
  const second = await expect(200, "GET", "patients?limit=5&offset=5", admin);
  assert.equal(second.total, all.items.length);
  assert.deepEqual(second.items, all.items.slice(5, 10));
});

test("departments: create, update, delete, no duplicates", async () => {
  const created = await expect(201, "POST", "departments", admin, { name: "Neurology", location: "Block D" });
  const duplicate = await expect(409, "POST", "departments", admin, { name: "Neurology", location: "Block E" });
  assert.match(duplicate.detail, /already exists/);
  const path = `departments/${created.department_id}`;
  const changed = await expect(200, "PUT", path, admin, { name: "Neurology", location: "Block F" });
  assert.equal(changed.location, "Block F");
  await expect(204, "DELETE", path, admin);
  assert.match((await expect(409, "DELETE", `departments/${id("b", 1)}`, admin)).detail, /staff members/);
});

test("doctors: one transaction writes two tables", async () => {
  const body = {
    full_name: "Dr. New Person", email: "New.Person@hospital.example", password: "a-long-password",
    department_id: id("b", 2), specialization: "Electrophysiology", license_number: "MED-9999",
    consultation_fee: 99.5, years_of_experience: 3,
  };
  const created = await expect(201, "POST", "doctors", admin, body);
  assert.equal(created.department_name, "Cardiology");
  assert.equal(created.email, "new.person@hospital.example");

  // A duplicate license must also undo the staff row.
  const clash = await expect(409, "POST", "doctors", admin, { ...body, email: "second@hospital.example" });
  assert.match(clash.detail, /license/);
  assert.equal((await query("SELECT 1 FROM staff WHERE email = 'second@hospital.example'")).length, 0);

  await expect(204, "DELETE", `doctors/${created.doctor_id}`, admin);
  assert.equal((await query("SELECT 1 FROM staff WHERE staff_id = $1", [created.staff_id])).length, 0);
  await expect(409, "DELETE", `doctors/${DOCTOR_1}`, admin);
});

test("appointments: no double booking, cancelled times are free again", async () => {
  const when = at(101);
  const first = await book(201, admin, SARA, when);
  assert.match((await book(409, admin, PETER, when)).detail, /already has an appointment/);
  const path = `appointments/${first.appointment_id}`;
  assert.equal((await expect(200, "PATCH", `${path}/status`, admin, { status: "CANCELLED" })).status, "CANCELLED");
  const second = await book(201, admin, PETER, when);
  const moved = await expect(200, "PUT", `appointments/${second.appointment_id}`, admin, {
    patient_id: PETER, doctor_id: DOCTOR_1, scheduled_at: at(101, 9), duration_minutes: "45", reason: "Moved",
  });
  assert.deepEqual([moved.reason, moved.duration_minutes, moved.scheduled_at], ["Moved", 45, at(101, 9)]);
  await expect(204, "DELETE", path, admin);
  await expect(204, "DELETE", `appointments/${second.appointment_id}`, admin);
});

test("appointments can be filtered and sorted", async () => {
  const done = await expect(200, "GET", `appointments?status=COMPLETED&doctor_id=${DOCTOR_1}&limit=500`, admin);
  assert.ok(done.total === done.items.length && done.total > 0);
  assert.ok(done.items.every((row) => row.status === "COMPLETED" && row.doctor_id === DOCTOR_1));
  const future = await expect(200, "GET", `appointments?date_from=${at(1, 0)}&order=asc&limit=500`, admin);
  const times = future.items.map((row) => row.scheduled_at);
  assert.ok(times.length > 0 && times[0] >= at(1, 0));
  assert.deepEqual(times, times.toSorted());
});

test("invoices and payments", async () => {
  const { patient_id } = await newPatient();
  const today = new Date().toISOString().slice(0, 10);
  const dates = { issued_on: today, due_on: today };
  const invoice = await expect(201, "POST", "invoices", admin, {
    patient_id, description: "Test", amount: 100.1, ...dates,
  });
  const path = `invoices/${invoice.invoice_id}`;
  const part = await expect(201, "POST", `${path}/payments`, admin, { amount: 40, method: "CARD" });
  assert.deepEqual([part.payment_status, part.balance], ["PARTLY_PAID", 60.1]);
  await expect(409, "POST", `${path}/payments`, admin, { amount: 60.11 });
  assert.equal((await expect(201, "POST", `${path}/payments`, admin, { amount: "60.10" })).payment_status, "PAID");
  await expect(409, "DELETE", path, admin);
  await expect(422, "POST", `${path}/payments`, admin, { amount: 0.001 });

  // Change the invoice, then remove the payments and the invoice itself.
  await expect(409, "PUT", path, admin, { description: "Changed", amount: 90, ...dates });
  const raised = await expect(200, "PUT", path, admin, { description: "Changed", amount: 120, ...dates });
  assert.deepEqual([raised.description, raised.balance, raised.payment_status], ["Changed", 19.9, "PARTLY_PAID"]);
  let left;
  for (const { payment_id } of raised.payments) {
    left = await expect(200, "DELETE", `${path}/payments/${payment_id}`, admin);
  }
  assert.equal(left.payment_status, "UNPAID");
  await expect(404, "DELETE", `${path}/payments/${raised.payments[0].payment_id}`, admin);
  await expect(204, "DELETE", path, admin);
});

test("two payments at the same moment cannot pay an invoice twice", async () => {
  const { patient_id } = await newPatient();
  const { invoice_id } = await expect(201, "POST", "invoices", admin, {
    patient_id, description: "Test", amount: 50, issued_on: "2026-01-01", due_on: "2026-01-01",
  });
  const answers = await Promise.all(
    Array.from({ length: 5 }, () => send("POST", `invoices/${invoice_id}/payments`, admin, { amount: 50 }))
  );
  assert.deepEqual(answers.map((answer) => answer.status).toSorted(), [201, 409, 409, 409, 409]);
});

// -------------------------------------------------------------- MongoDB CRUD
test("medical records: create, read, update, delete", async () => {
  const created = await newRecord(201, admin, {
    symptoms: ["Fever"], vitals: { temperature: 38, blood_pressure: "120/80", heart_rate: 85 },
    additional_findings: { eye: { left: "6/6" } },
  });
  const path = `medical-records/${created.id}`;
  const stored = await expect(200, "GET", path, admin);
  assert.equal(stored.vitals.heart_rate, 85);
  assert.deepEqual(stored.additional_findings, { eye: { left: "6/6" } });
  const changed = await expect(200, "PUT", path, admin, { visit_date: at(0), diagnosis: "Changed" });
  assert.equal(changed.diagnosis, "Changed");
  assert.equal((await expect(200, "GET", "medical-records?search=changed", admin)).total, 1);
  await expect(204, "DELETE", path, admin);
  await expect(404, "GET", path, admin);
  await expect(404, "GET", "medical-records/not-an-id", admin);
});

test("prescriptions: create, update, search, delete", async () => {
  const created = await expect(201, "POST", "prescriptions", doctor, {
    patient_id: SARA, doctor_id: DOCTOR_1, medications: [TESTAMOL],
  });
  const path = `prescriptions/${created.id}`;
  const changed = await expect(200, "PUT", path, doctor, {
    medications: [{ ...TESTAMOL, dosage: "10 mg" }], status: "COMPLETED",
  });
  assert.deepEqual([changed.medications[0].dosage, changed.status], ["10 mg", "COMPLETED"]);
  assert.equal((await expect(200, "GET", "prescriptions?search=testamol", doctor)).total, 1);
  await expect(204, "DELETE", path, doctor);
});

test("laboratory reports: create, complete, delete", async () => {
  const base = { test_name: "Urine test", category: "Biochemistry" };
  const created = await expect(201, "POST", "lab-reports", admin, { ...base, patient_id: SARA, doctor_id: DOCTOR_1 });
  assert.deepEqual([created.status, created.reported_at], ["PENDING", null]);
  const path = `lab-reports/${created.id}`;
  await expect(422, "PUT", path, admin, { ...base, status: "COMPLETED" });
  const results = [{ parameter: "Colour", value: "Yellow" }, { parameter: "pH", value: 6.5 }];
  const done = await expect(200, "PUT", path, admin, { ...base, status: "COMPLETED", results });
  assert.ok(done.reported_at);
  assert.deepEqual(done.results.map((row) => row.value), ["Yellow", 6.5]);
  await expect(204, "DELETE", path, admin);
});

test("patient activity: notes can be changed, system entries cannot", async () => {
  const created = await expect(201, "POST", "patient-activity", doctor, {
    patient_id: SARA, description: "Prefers morning visits",
  });
  const path = `patient-activity/${created.id}`;
  await expect(200, "PUT", path, doctor, { description: "Prefers evenings" });
  assert.equal((await expect(200, "GET", path, doctor)).description, "Prefers evenings");
  const listed = await expect(200, "GET", `patient-activity?patient_id=${SARA}`, doctor);
  assert.equal(listed.items[0].id, created.id);
  await expect(204, "DELETE", path, doctor);
  await expect(404, "GET", path, doctor);

  const system = await db.patient_activity.findOne({ patient_id: SARA, activity_type: "PRESCRIPTION_CREATED" });
  await expect(409, "DELETE", `patient-activity/${system._id}`, admin);
  const other = await expect(201, "POST", "patient-activity", admin, { patient_id: SARA, description: "By admin" });
  await expect(403, "DELETE", `patient-activity/${other.id}`, doctor);
  await expect(403, "POST", "patient-activity", doctor, { patient_id: PETER, description: "X" });
});

test("the MongoDB validator rejects incomplete documents", async () => {
  await assert.rejects(
    db.medical_records.insertOne({ patient_id: SARA, diagnosis: "No doctor" }), /Document failed validation/
  );
});

// --------------------------------------------------------- hybrid operations
test("the full profile combines both databases", async () => {
  const profile = await expect(200, "GET", `patients/${SARA}/full-profile`, admin);
  assert.equal(profile.patient.full_name, "Sara Ahmed");
  for (const section of ["appointments", "medical_records", "prescriptions", "lab_reports", "activity"]) {
    assert.ok(profile[section].length > 0, section);
  }
  assert.equal(profile.billing.total_invoiced, sum(profile.billing.invoices, "amount"));
  assert.equal(profile.billing.outstanding, sum(profile.billing.invoices, "balance"));
  assert.equal((await expect(200, "GET", `patients/${SARA}/full-profile`, doctor)).billing, null);
});

test("a MongoDB write needs an existing PostgreSQL row", async () => {
  await newRecord(404, admin, { patient_id: id("a", 999) });
});

test("saving a medical record completes the appointment", async () => {
  const { appointment_id } = await book(201, doctor, SARA, at(102));
  await newRecord(201, doctor, { appointment_id });
  assert.equal((await expect(200, "GET", `appointments/${appointment_id}`, doctor)).status, "COMPLETED");
});

test("if PostgreSQL fails, the MongoDB document is removed again", async () => {
  const { appointment_id } = await book(201, admin, SARA, at(103));
  // This rule makes the second step, the UPDATE in PostgreSQL, fail.
  await query("ALTER TABLE appointments ADD CONSTRAINT ck_test CHECK (status <> 'COMPLETED') NOT VALID");
  try {
    await newRecord(409, admin, { appointment_id, diagnosis: "Must be undone" });
  } finally {
    await query("ALTER TABLE appointments DROP CONSTRAINT ck_test");
  }
  assert.equal(await db.medical_records.countDocuments({ diagnosis: "Must be undone" }), 0);
  assert.equal((await expect(200, "GET", `appointments/${appointment_id}`, admin)).status, "SCHEDULED");
});

test("deleting leaves no references to missing data", async () => {
  const { appointment_id } = await book(201, admin, SARA, at(105));
  const record = await newRecord(201, admin, { appointment_id });
  const prescription = await expect(201, "POST", "prescriptions", admin, {
    patient_id: SARA, doctor_id: DOCTOR_1, medical_record_id: record.id, medications: [TESTAMOL],
  });
  assert.equal(prescription.medical_record_id, record.id);
  await expect(204, "DELETE", `appointments/${appointment_id}`, admin);
  assert.equal((await expect(200, "GET", `medical-records/${record.id}`, admin)).appointment_id, undefined);
  await expect(204, "DELETE", `medical-records/${record.id}`, admin);
  assert.equal((await expect(200, "GET", `prescriptions/${prescription.id}`, admin)).medical_record_id, undefined);
  await expect(204, "DELETE", `prescriptions/${prescription.id}`, admin);
});

test("deleting a patient cleans both databases", async () => {
  const { patient_id } = await newPatient();
  await book(201, admin, patient_id, at(104));
  await newRecord(201, admin, { patient_id });
  assert.equal(await db.medical_records.countDocuments({ patient_id }), 1);
  await expect(204, "DELETE", `patients/${patient_id}`, admin);
  assert.equal(await db.medical_records.countDocuments({ patient_id }), 0);
  assert.equal(await db.patient_activity.countDocuments({ patient_id }), 0);
});

test("a refused patient delete changes nothing", async () => {
  const before = await db.medical_records.countDocuments({ patient_id: SARA });
  assert.match((await expect(409, "DELETE", `patients/${SARA}`, admin)).detail, /invoices/);
  assert.ok(before > 0);
  assert.equal(await db.medical_records.countDocuments({ patient_id: SARA }), before);
});

test("the analytics match the databases", async () => {
  const data = await expect(200, "GET", "analytics", admin);
  const { total } = await expect(200, "GET", "appointments?limit=1", admin);
  assert.equal(sum(data.appointments_by_status.rows, "total"), total);
  const patients = await expect(200, "GET", "patients?limit=1", admin);
  assert.equal(sum(data.patients_by_age_group.rows, "total"), patients.total);
  assert.equal(sum(data.patients_by_gender.rows, "total"), patients.total);
  assert.equal(sum(data.doctor_workload.rows, "medical_records"), await db.medical_records.countDocuments({}));
  assert.equal((await expect(200, "GET", "analytics/dashboard", admin)).appointments, total);
  assert.equal((await expect(200, "GET", "analytics/dashboard", doctor)).revenue, null);
});

test("health and unknown addresses", async () => {
  assert.deepEqual(await expect(200, "GET", "health"), { postgresql: "connected", mongodb: "connected" });
  await expect(404, "GET", "nothing");
});

test("printed queries can be pasted into pgAdmin and mongosh", () => {
  const text = fillInValues("SELECT $1, $2, $3, $10, $4", ["O'Hara", null, 5, true, 0, 0, 0, 0, 0, new Date(0)]);
  assert.equal(text, "SELECT 'O''Hara', NULL, 5, '1970-01-01T00:00:00.000Z', true");
  assert.equal(fillInValues("$1", ["$2b$12$secret"]), "'(password hash)'");
  assert.equal(
    toShellText({ _id: new ObjectId("650000000000000000000001"), $set: { "vitals.heart_rate": 90 } }),
    '{ _id: ObjectId("650000000000000000000001"), $set: { "vitals.heart_rate": 90 } }'
  );
});
