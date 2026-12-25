// The Express application: which file answers which address.
import cors from "cors";
import express from "express";

import { CORS_ORIGINS } from "./config.js";
import { pingMongo } from "./database/mongo.js";
import { query } from "./database/postgres.js";
import analytics from "./routes/analytics.js";
import appointments from "./routes/appointments.js";
import auth from "./routes/auth.js";
import billing from "./routes/billing.js";
import departments from "./routes/departments.js";
import doctors from "./routes/doctors.js";
import labReports from "./routes/lab_reports.js";
import medicalRecords from "./routes/medical_records.js";
import patientActivity from "./routes/patient_activity.js";
import patients from "./routes/patients.js";
import prescriptions from "./routes/prescriptions.js";
import { handleError, handleNotFound } from "./utils/errors.js";

const app = express();
app.disable("x-powered-by");
app.use(cors({ origin: CORS_ORIGINS }));
app.use(express.json({ limit: "1mb" }));

app.use("/api/auth", auth);
app.use("/api/patients", patients);
app.use("/api/doctors", doctors);
app.use("/api/departments", departments);
app.use("/api/appointments", appointments);
app.use("/api/medical-records", medicalRecords);
app.use("/api/prescriptions", prescriptions);
app.use("/api/lab-reports", labReports);
app.use("/api/patient-activity", patientActivity);
app.use("/api/invoices", billing);
app.use("/api/analytics", analytics);

/** Ask both databases for an answer. An error becomes a 503 response. */
app.get("/api/health", async (request, response) => {
  await query("SELECT 1");
  await pingMongo();
  response.json({ postgresql: "connected", mongodb: "connected" });
});

app.use(handleNotFound);
app.use(handleError);

export default app;
