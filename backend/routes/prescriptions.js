import { Router } from "express";

import { db } from "../database/mongo.js";
import {
  addNames, documentFilter, ensureCanViewPatient, ensureDoctor, ensureFound, ensureOwnDoctorId,
  ensurePatient, logActivity, toObjectId, withoutNulls,
} from "../services/hybrid_service.js";
import { requireUser } from "../utils/auth.js";
import { HttpError } from "../utils/errors.js";
import { check, prescriptionCreate, prescriptionList, prescriptionUpdate } from "../utils/schemas.js";

const router = Router();

const medicineNames = (document) => document.medications.map((medicine) => medicine.name).join(", ");

router.get("/", requireUser, async (request, response) => {
  const { limit, offset, ...filters } = check(prescriptionList, request.query);
  const filter = await documentFilter(request.user, filters, ["medications.name"]);
  const documents = await db.prescriptions
    .find(filter).sort({ issued_at: -1, _id: -1 }).skip(offset).limit(limit).toArray();
  const total = await db.prescriptions.countDocuments(filter);
  response.json({ items: await addNames(documents), total });
});

router.post("/", requireUser, async (request, response) => {
  const data = check(prescriptionCreate, request.body);
  await ensurePatient(data.patient_id);
  await ensureDoctor(data.doctor_id);
  ensureOwnDoctorId(request.user, data.doctor_id);
  await ensureCanViewPatient(request.user, data.patient_id);

  const document = {
    patient_id: data.patient_id,
    doctor_id: data.doctor_id,
    medications: data.medications.map(withoutNulls), // embedded documents
    status: data.status,
    notes: data.notes,
    issued_at: new Date(),
  };
  if (data.medical_record_id) {
    const record = ensureFound(
      await db.medical_records.findOne({ _id: toObjectId(data.medical_record_id) })
    );
    if (record.patient_id !== data.patient_id) {
      throw new HttpError(409, "The medical record belongs to another patient");
    }
    document.medical_record_id = record._id; // reference inside MongoDB
  }

  await db.prescriptions.insertOne(document); // adds _id to the document
  await logActivity(
    data.patient_id, request.user, "PRESCRIPTION_CREATED",
    `Prescribed ${medicineNames(document)}`, { medicine_count: document.medications.length }
  );
  const [prescription] = await addNames([document]);
  response.status(201).json(prescription);
});

router.get("/:id", requireUser, async (request, response) => {
  const document = ensureFound(await db.prescriptions.findOne({ _id: toObjectId(request.params.id) }));
  await ensureCanViewPatient(request.user, document.patient_id);
  const [prescription] = await addNames([document]);
  response.json(prescription);
});

router.put("/:id", requireUser, async (request, response) => {
  const data = check(prescriptionUpdate, request.body);
  const document = ensureFound(await db.prescriptions.findOne({ _id: toObjectId(request.params.id) }));
  ensureOwnDoctorId(request.user, document.doctor_id);
  const changes = {
    medications: data.medications.map(withoutNulls),
    status: data.status,
    notes: data.notes,
    updated_at: new Date(),
  };
  await db.prescriptions.updateOne({ _id: document._id }, { $set: changes });
  await logActivity(
    document.patient_id, request.user, "PRESCRIPTION_UPDATED",
    `Prescription updated: ${medicineNames(changes)}`, { status: data.status }
  );
  const [prescription] = await addNames([{ ...document, ...changes }]);
  response.json(prescription);
});

router.delete("/:id", requireUser, async (request, response) => {
  const document = ensureFound(await db.prescriptions.findOne({ _id: toObjectId(request.params.id) }));
  ensureOwnDoctorId(request.user, document.doctor_id);
  await db.prescriptions.deleteOne({ _id: document._id });
  await logActivity(
    document.patient_id, request.user, "PRESCRIPTION_DELETED", `Prescription deleted: ${medicineNames(document)}`
  );
  response.status(204).end();
});

export default router;
