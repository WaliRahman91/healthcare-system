// The timeline of a patient.
//
// The backend writes most entries itself, for example "Appointment booked".
// Users can add notes. Only notes can be changed or deleted, so nobody can
// rewrite what the system has recorded.
import { Router } from "express";

import { db } from "../database/mongo.js";
import {
  addNames, documentFilter, ensureCanViewPatient, ensureFound, ensurePatient, toObjectId,
} from "../services/hybrid_service.js";
import { isAdmin, requireUser } from "../utils/auth.js";
import { HttpError } from "../utils/errors.js";
import { activityList, check, noteCreate, noteUpdate } from "../utils/schemas.js";

const router = Router();

async function getOwnNote(request) {
  const document = ensureFound(await db.patient_activity.findOne({ _id: toObjectId(request.params.id) }));
  if (document.activity_type !== "NOTE") {
    throw new HttpError(409, "Entries written by the system cannot be changed");
  }
  if (!isAdmin(request.user) && document.actor.staff_id !== request.user.staff_id) {
    throw new HttpError(403, "You can only do this for your own notes");
  }
  return document;
}

router.get("/", requireUser, async (request, response) => {
  const { limit, offset, ...filters } = check(activityList, request.query);
  const filter = await documentFilter(request.user, filters, ["description"]);
  const documents = await db.patient_activity
    .find(filter).sort({ created_at: -1, _id: -1 }).skip(offset).limit(limit).toArray();
  const total = await db.patient_activity.countDocuments(filter);
  response.json({ items: await addNames(documents), total });
});

router.post("/", requireUser, async (request, response) => {
  const data = check(noteCreate, request.body);
  await ensurePatient(data.patient_id);
  await ensureCanViewPatient(request.user, data.patient_id);
  const { staff_id, full_name, role } = request.user;
  const document = {
    patient_id: data.patient_id,
    activity_type: "NOTE",
    description: data.description,
    actor: { staff_id, name: full_name, role },
    created_at: new Date(),
  };
  await db.patient_activity.insertOne(document); // adds _id to the document
  const [note] = await addNames([document]);
  response.status(201).json(note);
});

router.get("/:id", requireUser, async (request, response) => {
  const document = ensureFound(await db.patient_activity.findOne({ _id: toObjectId(request.params.id) }));
  await ensureCanViewPatient(request.user, document.patient_id);
  const [entry] = await addNames([document]);
  response.json(entry);
});

router.put("/:id", requireUser, async (request, response) => {
  const { description } = check(noteUpdate, request.body);
  const document = await getOwnNote(request);
  const changes = { description, updated_at: new Date() };
  await db.patient_activity.updateOne({ _id: document._id }, { $set: changes });
  const [note] = await addNames([{ ...document, ...changes }]);
  response.json(note);
});

router.delete("/:id", requireUser, async (request, response) => {
  const document = await getOwnNote(request);
  await db.patient_activity.deleteOne({ _id: document._id });
  response.status(204).end();
});

export default router;
