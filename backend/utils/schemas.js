// Checks the data that the website sends, before any query runs.
// Wrong data gets the answer 422 with a readable sentence.
import { z } from "zod";

import { HttpError } from "./errors.js";
import { passwordProblem } from "./security.js";

z.config({
  customError: (issue) => (issue.input === undefined || issue.input === null ? "is required" : undefined),
});

/** Returns the checked data, or throws a 422 error. */
export function check(schema, data) {
  const result = schema.safeParse(data ?? {});
  if (result.success) return result.data;
  const problems = result.error.issues.map((issue) => {
    const field = issue.path.join(" ").replaceAll("_", " ");
    return field ? `${field}: ${issue.message}` : issue.message;
  });
  throw new HttpError(422, problems.join(". "));
}

// --------------------------------------------------------- building blocks
const text = (max, min = 1) =>
  z.string().trim()
    .min(min, min === 1 ? "must not be empty" : `must have at least ${min} characters`)
    .max(max, `must have at most ${max} characters`);
const optional = (schema) => schema.nullish().transform((value) => value ?? null);
const uuid = z.guid("is not a valid id").transform((value) => value.toLowerCase());
const day = z.iso.date("is not a valid date");
const timestamp = z.iso.datetime({ offset: true, error: "is not a valid date and time" })
  .transform((value) => new Date(value));

// Number inputs in a browser send text, so "40" is accepted as 40.
const number = (schema) =>
  z.preprocess((value) => (typeof value === "string" && value.trim() ? Number(value) : value), schema);
const between = (schema, min, max) =>
  schema.min(min, `must be at least ${min}`).max(max, `must be at most ${max}`);
const wholeNumber = (min, max) => number(between(z.number().int("must be a whole number"), min, max));
const money = (schema) =>
  number(schema.max(99999999.99, "is too large").refine(
    (value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6, "can have at most 2 decimal places"
  ));
const email = z.email("is not a valid email address").max(255).transform((value) => value.toLowerCase());

// strictObject refuses unknown fields, which catches typing mistakes.
const input = z.strictObject;

// ------------------------------------------------------- lists and addresses
export const idSchema = uuid;
const page = {
  search: z.string().optional().transform((value) => value?.trim() || null),
  limit: wholeNumber(1, 500).default(50),
  offset: number(z.number().int().min(0, "must be at least 0")).default(0),
};
const filterId = optional(uuid);

export const patientList = z.object(page);
export const doctorList = z.object({ ...page, department_id: filterId });

// -------------------------------------------------------------- PostgreSQL
export const loginInput = z.object({ email: z.string().max(255), password: z.string().max(200) });

export const patientInput = input({
  full_name: text(120),
  date_of_birth: day.refine(
    (value) => value >= "1900-01-01" && value <= new Date().toISOString().slice(0, 10),
    "Date of birth must be between 1900 and today"
  ),
  gender: z.enum(["Female", "Male", "Other"]),
  blood_group: optional(z.enum(["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"])),
  phone: text(30, 5),
  email: optional(email),
  address: optional(text(500)),
  emergency_contact_name: optional(text(120)),
  emergency_contact_phone: optional(text(30)),
});

export const departmentInput = input({
  name: text(100),
  location: text(100),
  phone: optional(text(30)),
  description: optional(text(500)),
});

export const doctorUpdate = input({
  full_name: text(120),
  email,
  phone: optional(text(30)),
  department_id: uuid,
  is_active: z.boolean().default(true),
  specialization: text(100),
  license_number: text(50),
  consultation_fee: money(z.number().min(0, "must be at least 0")),
  years_of_experience: wholeNumber(0, 70),
});
export const doctorCreate = doctorUpdate.extend({
  password: z.string().superRefine((value, context) => {
    const problem = passwordProblem(value);
    if (problem) context.addIssue({ code: "custom", message: problem });
  }),
});

const appointmentStatus = z.enum(["SCHEDULED", "COMPLETED", "CANCELLED", "NO_SHOW"]);
export const appointmentInput = input({
  patient_id: uuid,
  doctor_id: uuid,
  scheduled_at: timestamp,
  duration_minutes: wholeNumber(5, 240).default(30),
  reason: text(255),
  status: appointmentStatus.default("SCHEDULED"),
});
export const statusInput = input({ status: appointmentStatus });
export const appointmentList = z.object({
  ...page,
  status: optional(appointmentStatus),
  doctor_id: filterId,
  patient_id: filterId,
  date_from: optional(timestamp),
  date_to: optional(timestamp),
  order: z.enum(["asc", "desc"]).default("desc"),
});

const invoiceFields = {
  description: text(255),
  amount: money(z.number().positive("must be more than 0")),
  issued_on: day,
  due_on: day,
};
const datesInOrder = [
  (data) => data.due_on >= data.issued_on,
  "The due date cannot be before the issue date",
];
export const invoiceUpdate = input(invoiceFields).refine(...datesInOrder);
export const invoiceCreate = input({
  ...invoiceFields, patient_id: uuid, appointment_id: optional(uuid),
}).refine(...datesInOrder);
export const paymentInput = input({
  amount: money(z.number().positive("must be more than 0")),
  method: z.enum(["CASH", "CARD", "BANK_TRANSFER", "INSURANCE"]).default("CASH"),
});
export const invoiceList = z.object({
  ...page, payment_status: optional(z.enum(["UNPAID", "PARTLY_PAID", "PAID"])),
});

// ----------------------------------------------------------------- MongoDB
const recordFields = {
  visit_date: timestamp,
  diagnosis: text(200),
  symptoms: z.array(text(100)).max(30).default([]),
  doctor_notes: optional(text(5000)),
  // Embedded document. Every reading is optional.
  vitals: input({
    temperature: optional(number(between(z.number(), 25, 45))),
    blood_pressure: optional(z.string().regex(/^\d{2,3}\/\d{2,3}$/, "must look like 120/80")),
    heart_rate: optional(wholeNumber(20, 300)),
    weight_kg: optional(number(z.number().positive("must be more than 0").max(500, "must be at most 500"))),
  }).default({}),
  // The flexible part: each speciality can store its own fields.
  additional_findings: z.record(z.string(), z.any()).default({}),
};
export const recordUpdate = input(recordFields);
export const recordCreate = input({
  ...recordFields, patient_id: uuid, doctor_id: uuid, appointment_id: optional(uuid),
});
export const recordList = z.object({ ...page, patient_id: filterId, doctor_id: filterId });

const prescriptionStatus = z.enum(["ACTIVE", "COMPLETED", "CANCELLED"]);
const prescriptionFields = {
  medications: z.array(input({
    name: text(120),
    dosage: text(60),
    frequency: text(80),
    duration_days: optional(wholeNumber(1, 3650)),
    instructions: optional(text(300)),
  })).min(1, "Add at least one medicine").max(30),
  status: prescriptionStatus.default("ACTIVE"),
  notes: optional(text(2000)),
};
export const prescriptionUpdate = input(prescriptionFields);
export const prescriptionCreate = input({
  ...prescriptionFields, patient_id: uuid, doctor_id: uuid, medical_record_id: optional(z.string()),
});
export const prescriptionList = z.object({
  ...page, patient_id: filterId, status: optional(prescriptionStatus),
});

const labStatus = z.enum(["PENDING", "COMPLETED"]);
const labFields = {
  test_name: text(120),
  category: optional(text(80)),
  status: labStatus.default("PENDING"),
  results: z.array(input({
    parameter: text(100),
    value: z.union([z.number(), text(100)], "must be a number or text"),
    unit: optional(text(30)),
    reference_range: optional(text(60)),
    flag: z.enum(["LOW", "NORMAL", "HIGH", "ABNORMAL"]).default("NORMAL"),
  })).max(100).default([]),
  remarks: optional(text(2000)),
};
const completedNeedsResults = [
  (data) => data.status !== "COMPLETED" || data.results.length > 0,
  "Add at least one result before completing the report",
];
export const labUpdate = input(labFields).refine(...completedNeedsResults);
export const labCreate = input({ ...labFields, patient_id: uuid, doctor_id: uuid })
  .refine(...completedNeedsResults);
export const labList = z.object({ ...page, patient_id: filterId, status: optional(labStatus) });

export const noteUpdate = input({ description: text(1000) });
export const noteCreate = input({ description: text(1000), patient_id: uuid });
export const activityList = z.object({ ...page, patient_id: filterId });
