// Administrators manage laboratory reports. Doctors can read them.
import { Router } from "express";

import { db } from "../database/mongo.js";
import {
  addNames, documentFilter, ensureCanViewPatient, ensureDoctor, ensureFound, ensurePatient,
  logActivity, toObjectId, withoutNulls,
} from "../services/hybrid_service.js";
import { requireAdmin, requireUser } from "../utils/auth.js";
import { check, labCreate, labList, labUpdate } from "../utils/schemas.js";

const router = Router();

/** reported_at is set when results are completed and kept on later edits. */
const toFields = (data, reportedAt = null) => ({
  test_name: data.test_name,
  category: data.category,
  status: data.status,
  results: data.results.map(withoutNulls), // embedded documents
  remarks: data.remarks,
  reported_at: data.status === "PENDING" ? null : reportedAt ?? new Date(),
});

const logCompleted = (document, user) =>
  logActivity(
    document.patient_id, user, "LAB_REPORT_COMPLETED", `${document.test_name} results available`,
    { abnormal_results: document.results.filter((result) => result.flag !== "NORMAL").length }
  );

router.get("/", requireUser, async (request, response) => {
  const { limit, offset, ...filters } = check(labList, request.query);
  const filter = await documentFilter(request.user, filters, ["test_name", "category"]);
  const documents = await db.lab_reports
    .find(filter).sort({ ordered_at: -1, _id: -1 }).skip(offset).limit(limit).toArray();
  const total = await db.lab_reports.countDocuments(filter);
  response.json({ items: await addNames(documents), total });
});

router.post("/", requireAdmin, async (request, response) => {
  const data = check(labCreate, request.body);
  await ensurePatient(data.patient_id);
  await ensureDoctor(data.doctor_id);
  const document = {
    patient_id: data.patient_id,
    doctor_id: data.doctor_id,
    ...toFields(data),
    ordered_at: new Date(),
  };
  await db.lab_reports.insertOne(document); // adds _id to the document
  if (data.status === "COMPLETED") await logCompleted(document, request.user);
  else await logActivity(data.patient_id, request.user, "LAB_TEST_ORDERED", `${data.test_name} ordered`);
  const [report] = await addNames([document]);
  response.status(201).json(report);
});

router.get("/:id", requireUser, async (request, response) => {
  const document = ensureFound(await db.lab_reports.findOne({ _id: toObjectId(request.params.id) }));
  await ensureCanViewPatient(request.user, document.patient_id);
  const [report] = await addNames([document]);
  response.json(report);
});

router.put("/:id", requireAdmin, async (request, response) => {
  const data = check(labUpdate, request.body);
  const document = ensureFound(await db.lab_reports.findOne({ _id: toObjectId(request.params.id) }));
  const changes = { ...toFields(data, document.reported_at), updated_at: new Date() };
  await db.lab_reports.updateOne({ _id: document._id }, { $set: changes });
  const updated = { ...document, ...changes };
  if (document.status === "PENDING" && data.status === "COMPLETED") await logCompleted(updated, request.user);
  const [report] = await addNames([updated]);
  response.json(report);
});

router.delete("/:id", requireAdmin, async (request, response) => {
  const document = ensureFound(await db.lab_reports.findOne({ _id: toObjectId(request.params.id) }));
  await db.lab_reports.deleteOne({ _id: document._id });
  await logActivity(
    document.patient_id, request.user, "LAB_REPORT_DELETED", `${document.test_name} report deleted`
  );
  response.status(204).end();
});

export default router;
