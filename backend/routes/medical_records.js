import { Router } from "express";

import { db } from "../database/mongo.js";
import {
  addNames, createMedicalRecord, deleteMedicalRecord, documentFilter, ensureCanViewPatient,
  ensureFound, ensureOwnDoctorId, logActivity, toObjectId, withoutNulls,
} from "../services/hybrid_service.js";
import { requireAdmin, requireUser } from "../utils/auth.js";
import { check, recordCreate, recordList, recordUpdate } from "../utils/schemas.js";

const router = Router();

router.get("/", requireUser, async (request, response) => {
  const { limit, offset, ...filters } = check(recordList, request.query);
  const filter = await documentFilter(request.user, filters, ["diagnosis", "symptoms"]);
  const documents = await db.medical_records
    .find(filter).sort({ visit_date: -1, _id: -1 }).skip(offset).limit(limit).toArray();
  const total = await db.medical_records.countDocuments(filter);
  response.json({ items: await addNames(documents), total });
});

/** Hybrid write: MongoDB document + appointment status in PostgreSQL. */
router.post("/", requireUser, async (request, response) => {
  const document = await createMedicalRecord(request.user, check(recordCreate, request.body));
  const [record] = await addNames([document]);
  response.status(201).json(record);
});

router.get("/:id", requireUser, async (request, response) => {
  const document = ensureFound(await db.medical_records.findOne({ _id: toObjectId(request.params.id) }));
  await ensureCanViewPatient(request.user, document.patient_id);
  const [record] = await addNames([document]);
  response.json(record);
});

/** Doctors can correct the records that they wrote themselves. */
router.put("/:id", requireUser, async (request, response) => {
  const data = check(recordUpdate, request.body);
  const document = ensureFound(await db.medical_records.findOne({ _id: toObjectId(request.params.id) }));
  ensureOwnDoctorId(request.user, document.doctor_id);
  const changes = { ...data, vitals: withoutNulls(data.vitals), updated_at: new Date() };
  await db.medical_records.updateOne({ _id: document._id }, { $set: changes });
  await logActivity(
    document.patient_id, request.user, "MEDICAL_RECORD_UPDATED", `Medical record updated: ${data.diagnosis}`
  );
  const [record] = await addNames([{ ...document, ...changes }]);
  response.json(record);
});

router.delete("/:id", requireAdmin, async (request, response) => {
  const document = ensureFound(await db.medical_records.findOne({ _id: toObjectId(request.params.id) }));
  await deleteMedicalRecord(document._id);
  await logActivity(
    document.patient_id, request.user, "MEDICAL_RECORD_DELETED", `Medical record deleted: ${document.diagnosis}`
  );
  response.status(204).end();
});

export default router;
