// Statistics from PostgreSQL, from MongoDB, and from both together.
//
// Every report also returns the query that produced it. The Analytics page can
// therefore show the real query next to its result.
import { db } from "../database/mongo.js";
import { query } from "../database/postgres.js";
import { toShellText } from "../database/query_log.js";
import { isAdmin } from "../utils/auth.js";
import { visiblePatientIds } from "./hybrid_service.js";

// ---------------------------------------------------------------------
// SQL
// ---------------------------------------------------------------------
const PATIENTS_BY_AGE_GROUP = `
SELECT CASE
           WHEN date_part('year', age(date_of_birth)) < 18 THEN '0-17'
           WHEN date_part('year', age(date_of_birth)) < 40 THEN '18-39'
           WHEN date_part('year', age(date_of_birth)) < 60 THEN '40-59'
           ELSE '60+'
       END      AS label,
       COUNT(*) AS total
FROM patients
GROUP BY label
ORDER BY label
`;

const PATIENTS_BY_GENDER = `
SELECT gender AS label, COUNT(*) AS total
FROM patients
GROUP BY gender
ORDER BY total DESC, gender
`;

const APPOINTMENTS_BY_DEPARTMENT = `
SELECT d.name AS label, COUNT(a.appointment_id) AS total
FROM departments d
JOIN staff s          ON s.department_id = d.department_id
JOIN doctors doc      ON doc.staff_id = s.staff_id
LEFT JOIN appointments a ON a.doctor_id = doc.doctor_id
GROUP BY d.name
ORDER BY total DESC, d.name
`;

const APPOINTMENTS_BY_STATUS = `
SELECT status AS label, COUNT(*) AS total
FROM appointments
GROUP BY status
ORDER BY total DESC, status
`;

const REVENUE_BY_MONTH = `
SELECT to_char(month, 'YYYY-MM')   AS label,
       COALESCE(SUM(p.amount), 0)  AS total
FROM generate_series(
         date_trunc('month', CURRENT_DATE) - INTERVAL '5 months',
         date_trunc('month', CURRENT_DATE),
         INTERVAL '1 month'
     ) AS month
LEFT JOIN payments p ON date_trunc('month', p.paid_at) = month
GROUP BY month
ORDER BY month
`;

const AVERAGE_FEE_BY_DEPARTMENT = `
SELECT d.name AS label, ROUND(AVG(doc.consultation_fee), 2) AS total
FROM departments d
JOIN staff s     ON s.department_id = d.department_id
JOIN doctors doc ON doc.staff_id = s.staff_id
GROUP BY d.name
ORDER BY total DESC
`;

const DOCTOR_APPOINTMENTS = `
SELECT doc.doctor_id,
       s.full_name AS doctor_name,
       doc.specialization,
       COUNT(a.appointment_id)                                       AS appointments,
       COUNT(a.appointment_id) FILTER (WHERE a.status = 'COMPLETED') AS completed
FROM doctors doc
JOIN staff s             ON s.staff_id = doc.staff_id
LEFT JOIN appointments a ON a.doctor_id = doc.doctor_id
GROUP BY doc.doctor_id, s.full_name, doc.specialization
ORDER BY appointments DESC, s.full_name
`;

const PATIENT_AGES = `
SELECT patient_id, date_part('year', age(date_of_birth))::int AS age
FROM patients
`;

const DASHBOARD_COUNTS = `
SELECT (SELECT COUNT(*) FROM patients)                                AS patients,
       (SELECT COUNT(*) FROM doctors)                                 AS doctors,
       (SELECT COUNT(*) FROM appointments)                            AS appointments,
       (SELECT COUNT(*) FROM appointments WHERE status = 'COMPLETED') AS completed_appointments
`;

const DASHBOARD_REVENUE = `
SELECT (SELECT COALESCE(SUM(amount), 0) FROM payments) AS collected,
       (SELECT COALESCE(SUM(amount), 0) FROM payments
        WHERE paid_at >= date_trunc('month', now()))   AS collected_this_month,
       (SELECT COALESCE(SUM(amount), 0) FROM invoices)
         - (SELECT COALESCE(SUM(amount), 0) FROM payments) AS outstanding
`;

const DOCTOR_COUNTS = `
SELECT COUNT(*)                                     AS appointments,
       COUNT(*) FILTER (WHERE status = 'COMPLETED') AS completed_appointments
FROM appointments
WHERE doctor_id = $1
`;

// ---------------------------------------------------------------------
// MongoDB aggregation pipelines
// ---------------------------------------------------------------------
const TOP_DIAGNOSES = [
  { $group: { _id: "$diagnosis", total: { $sum: 1 } } },
  { $sort: { total: -1, _id: 1 } },
  { $limit: 8 },
];

const TOP_MEDICINES = [
  { $unwind: "$medications" },
  { $group: { _id: "$medications.name", total: { $sum: 1 } } },
  { $sort: { total: -1, _id: 1 } },
  { $limit: 8 },
];

const COUNT_BY_DOCTOR = [{ $group: { _id: "$doctor_id", total: { $sum: 1 } } }];

const DIAGNOSES_BY_PATIENT = [
  { $group: { _id: "$patient_id", diagnoses: { $addToSet: "$diagnosis" } } },
];

async function sqlReport(title, sql) {
  return { title, source: "PostgreSQL", query: sql.trim(), rows: await query(sql) };
}

async function mongoReport(title, collection, pipeline) {
  const groups = await db[collection].aggregate(pipeline).toArray();
  return {
    title,
    source: "MongoDB",
    query: showPipeline(collection, pipeline),
    rows: groups.map((group) => ({ label: group._id, total: group.total })),
  };
}

function showPipeline(collection, pipeline) {
  const stages = pipeline.map((stage) => `  ${toShellText(stage)}`).join(",\n");
  return `db.${collection}.aggregate([\n${stages}\n])`;
}

/** Hybrid report: appointments from SQL, documents written from MongoDB. */
async function getDoctorWorkload() {
  const doctors = await query(DOCTOR_APPOINTMENTS);
  const records = await db.medical_records.aggregate(COUNT_BY_DOCTOR).toArray();
  const issued = await db.prescriptions.aggregate(COUNT_BY_DOCTOR).toArray();
  const countFor = (groups, doctorId) => groups.find((group) => group._id === doctorId)?.total ?? 0;
  return {
    title: "Doctor workload",
    source: "PostgreSQL + MongoDB",
    query: [
      `-- 1. PostgreSQL${DOCTOR_APPOINTMENTS.trimEnd()}`,
      `// 2. MongoDB\n${showPipeline("medical_records", COUNT_BY_DOCTOR)}`,
      showPipeline("prescriptions", COUNT_BY_DOCTOR),
      "// 3. The backend matches the results on doctor_id",
    ].join("\n\n"),
    rows: doctors.map((doctor) => ({
      ...doctor,
      medical_records: countFor(records, doctor.doctor_id),
      prescriptions: countFor(issued, doctor.doctor_id),
    })),
  };
}

const AGE_GROUPS = [["0-17", 17], ["18-39", 39], ["40-59", 59], ["60+", Infinity]];

/** Hybrid report: ages come from SQL and diagnoses come from MongoDB. */
async function getDiagnosesByAge() {
  const patients = await query(PATIENT_AGES);
  const ageOf = new Map(patients.map((row) => [row.patient_id, row.age]));
  const rows = new Map();
  for (const { _id: patientId, diagnoses } of await db.medical_records.aggregate(DIAGNOSES_BY_PATIENT).toArray()) {
    if (!ageOf.has(patientId)) continue;
    const [group] = AGE_GROUPS.find(([, oldest]) => ageOf.get(patientId) <= oldest);
    for (const diagnosis of diagnoses) {
      if (!rows.has(diagnosis)) {
        rows.set(diagnosis, { diagnosis, groups: { "0-17": 0, "18-39": 0, "40-59": 0, "60+": 0 }, total: 0 });
      }
      rows.get(diagnosis).groups[group] += 1;
      rows.get(diagnosis).total += 1;
    }
  }
  return {
    title: "Patients per diagnosis and age group",
    source: "PostgreSQL + MongoDB",
    query: [
      `-- 1. PostgreSQL${PATIENT_AGES.trimEnd()}`,
      `// 2. MongoDB\n${showPipeline("medical_records", DIAGNOSES_BY_PATIENT)}`,
      "// 3. The backend matches the results on patient_id and counts each age group",
    ].join("\n\n"),
    rows: [...rows.values()].sort((a, b) => b.total - a.total || (a.diagnosis < b.diagnosis ? -1 : 1)),
  };
}

export async function getAnalytics() {
  return {
    patients_by_age_group: await sqlReport("Patients by age group", PATIENTS_BY_AGE_GROUP),
    patients_by_gender: await sqlReport("Patients by gender", PATIENTS_BY_GENDER),
    appointments_by_department: await sqlReport("Appointments by department", APPOINTMENTS_BY_DEPARTMENT),
    appointments_by_status: await sqlReport("Appointments by status", APPOINTMENTS_BY_STATUS),
    revenue_by_month: await sqlReport("Payments received per month", REVENUE_BY_MONTH),
    average_fee_by_department: await sqlReport("Average consultation fee", AVERAGE_FEE_BY_DEPARTMENT),
    top_diagnoses: await mongoReport("Most common diagnoses", "medical_records", TOP_DIAGNOSES),
    top_medicines: await mongoReport("Most prescribed medicines", "prescriptions", TOP_MEDICINES),
    doctor_workload: await getDoctorWorkload(),
    diagnoses_by_age: await getDiagnosesByAge(),
  };
}

/** Hospital totals for an administrator, own totals for a doctor. */
export async function getDashboardCounts(user) {
  if (isAdmin(user)) {
    const [counts] = await query(DASHBOARD_COUNTS);
    const [revenue] = await query(DASHBOARD_REVENUE);
    return { ...counts, revenue };
  }
  const [counts] = await query(DOCTOR_COUNTS, [user.doctor_id]);
  const patients = await visiblePatientIds(user);
  return { ...counts, patients: patients.length, doctors: null, revenue: null };
}
