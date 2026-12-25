// =====================================================================
// The MongoDB queries behind the website, page by page.
//
// These are the queries that the backend sends to MongoDB, with real values from
// the sample data. Paste them one at a time into the shell in MongoDB Compass
// (">_"), after typing:  use healthcare_db
//
// Documents that are added here are deleted again a few lines later.
// =====================================================================

// ---------------------------------------------------------------------
// Patients
// ---------------------------------------------------------------------

// 1. Add a patient
//    The backend also adds a line to the timeline of the patient.
db.patient_activity.insertOne({
  patient_id: "e00aa573-c3bd-41b7-8ae1-98456396ab9e",
  activity_type: "PATIENT_REGISTERED",
  description: "Patient registered",
  actor: {
    staff_id: "2263ae0f-239b-472a-8507-7c7f4760a952",
    name: "Hospital Admin",
    role: "ADMIN",
  },
  details: {},
  created_at: ISODate("2026-12-24T21:10:20.844Z"),
  _id: ObjectId("6b2d8a3c0bddb5835bac43ca"),
});

// ---------------------------------------------------------------------
// Full patient profile (both databases)
// ---------------------------------------------------------------------

// 2. Everything about Sara Ahmed
//    The same patient_id is used in PostgreSQL and in MongoDB.
db.medical_records
  .find({ patient_id: "a0000000-0000-4000-8000-000000000001" })
  .sort({ visit_date: -1 });

db.prescriptions
  .find({ patient_id: "a0000000-0000-4000-8000-000000000001" })
  .sort({ issued_at: -1 });

db.lab_reports
  .find({ patient_id: "a0000000-0000-4000-8000-000000000001" })
  .sort({ ordered_at: -1 });

db.patient_activity
  .find({ patient_id: "a0000000-0000-4000-8000-000000000001" })
  .sort({ created_at: -1 })
  .limit(50);

// ---------------------------------------------------------------------
// Doctors
// ---------------------------------------------------------------------

// 3. Delete a doctor
//    Does any document still belong to this doctor?
db.medical_records.findOne({ doctor_id: "2cececad-cc8a-41a6-a6da-ec838afc4ed6" });

db.prescriptions.findOne({ doctor_id: "2cececad-cc8a-41a6-a6da-ec838afc4ed6" });

db.lab_reports.findOne({ doctor_id: "2cececad-cc8a-41a6-a6da-ec838afc4ed6" });

// ---------------------------------------------------------------------
// Appointments
// ---------------------------------------------------------------------

// 4. Delete an appointment
//    Medical records stay, but no longer refer to the appointment.
db.medical_records.updateMany(
  { appointment_id: "e0000000-0000-4000-8000-000000000027" },
  { $unset: { appointment_id: "" } },
);

// ---------------------------------------------------------------------
// Medical records
// ---------------------------------------------------------------------

// 5. Search medical records
//    Text in the document, or a patient found by name in PostgreSQL.
db.medical_records
  .find({
    $or: [
      { patient_id: { $in: [] } },
      { diagnosis: { $regex: "fever", $options: "i" } },
      { symptoms: { $regex: "fever", $options: "i" } },
    ],
  })
  .sort({ visit_date: -1, _id: -1 })
  .limit(15);

db.medical_records.countDocuments({
  $or: [
    { patient_id: { $in: [] } },
    { diagnosis: { $regex: "fever", $options: "i" } },
    { symptoms: { $regex: "fever", $options: "i" } },
  ],
});

// 6. Add a medical record and complete the appointment
db.medical_records.insertOne({
  visit_date: ISODate("2026-12-24T09:00:00.000Z"),
  diagnosis: "Seasonal flu",
  symptoms: ["Fever", "Cough"],
  doctor_notes: "Patient advised to rest",
  vitals: { temperature: 38, blood_pressure: "120/80", heart_rate: 85 },
  additional_findings: { throat: "Slightly red" },
  patient_id: "a0000000-0000-4000-8000-000000000001",
  doctor_id: "d0000000-0000-4000-8000-000000000001",
  created_at: ISODate("2026-12-24T21:10:22.185Z"),
  _id: ObjectId("6b2d8a3e0bddb5835bac43ce"),
});

// 7. Open one medical record
db.medical_records.findOne({ _id: ObjectId("6b2d8a3e0bddb5835bac43ce") });

// 8. Change a medical record
//    $set changes only the named fields.
db.medical_records.updateOne(
  { _id: ObjectId("6b2d8a3e0bddb5835bac43ce") },
  {
    $set: {
      visit_date: ISODate("2026-12-24T09:00:00.000Z"),
      diagnosis: "Acute bronchitis",
      symptoms: ["Cough"],
      doctor_notes: null,
      vitals: { temperature: 37.2 },
      additional_findings: {},
      updated_at: ISODate("2026-12-24T21:10:22.280Z"),
    },
  },
);

// ---------------------------------------------------------------------
// Prescriptions
// ---------------------------------------------------------------------

// 9. Active prescriptions
db.prescriptions.find({ status: "ACTIVE" }).sort({ issued_at: -1, _id: -1 }).limit(15);

db.prescriptions.countDocuments({ status: "ACTIVE" });

// 10. Add a prescription
//    The medicines are embedded. medical_record_id is a reference.
db.prescriptions.insertOne({
  patient_id: "a0000000-0000-4000-8000-000000000001",
  doctor_id: "d0000000-0000-4000-8000-000000000001",
  medications: [
    { name: "Paracetamol", dosage: "500 mg", frequency: "3 times a day", duration_days: 5 },
  ],
  status: "ACTIVE",
  notes: null,
  issued_at: ISODate("2026-12-24T21:10:22.378Z"),
  medical_record_id: ObjectId("6b2d8a3e0bddb5835bac43ce"),
  _id: ObjectId("6b2d8a3e0bddb5835bac43d1"),
});

// 11. Change a prescription
db.prescriptions.findOne({ _id: ObjectId("6b2d8a3e0bddb5835bac43d1") });

db.prescriptions.updateOne(
  { _id: ObjectId("6b2d8a3e0bddb5835bac43d1") },
  {
    $set: {
      medications: [{ name: "Paracetamol", dosage: "500 mg", frequency: "2 times a day" }],
      status: "COMPLETED",
      notes: null,
      updated_at: ISODate("2026-12-24T21:10:22.427Z"),
    },
  },
);

// 12. Delete a medical record
//    First remove the reference from its prescriptions.
db.prescriptions.updateMany(
  { medical_record_id: ObjectId("6b2d8a3e0bddb5835bac43ce") },
  { $unset: { medical_record_id: "" } },
);

db.medical_records.deleteOne({ _id: ObjectId("6b2d8a3e0bddb5835bac43ce") });

// 13. Delete a prescription
db.prescriptions.deleteOne({ _id: ObjectId("6b2d8a3e0bddb5835bac43d1") });

// ---------------------------------------------------------------------
// Laboratory reports
// ---------------------------------------------------------------------

// 14. Pending laboratory reports
db.lab_reports.find({ status: "PENDING" }).sort({ ordered_at: -1, _id: -1 }).limit(15);

db.lab_reports.countDocuments({ status: "PENDING" });

// 15. Order a laboratory test
db.lab_reports.insertOne({
  patient_id: "a0000000-0000-4000-8000-000000000001",
  doctor_id: "d0000000-0000-4000-8000-000000000001",
  test_name: "Complete blood count",
  category: "Haematology",
  status: "PENDING",
  results: [],
  remarks: null,
  reported_at: null,
  ordered_at: ISODate("2026-12-24T21:10:22.620Z"),
  _id: ObjectId("6b2d8a3e0bddb5835bac43d6"),
});

// 16. Enter the results
db.lab_reports.findOne({ _id: ObjectId("6b2d8a3e0bddb5835bac43d6") });

db.lab_reports.updateOne(
  { _id: ObjectId("6b2d8a3e0bddb5835bac43d6") },
  {
    $set: {
      test_name: "Complete blood count",
      category: "Haematology",
      status: "COMPLETED",
      results: [
        {
          parameter: "Haemoglobin",
          value: 11.2,
          unit: "g/dL",
          reference_range: "12-16",
          flag: "LOW",
        },
      ],
      remarks: null,
      reported_at: ISODate("2026-12-24T21:10:22.670Z"),
      updated_at: ISODate("2026-12-24T21:10:22.670Z"),
    },
  },
);

// 17. Delete a laboratory report
db.lab_reports.deleteOne({ _id: ObjectId("6b2d8a3e0bddb5835bac43d6") });

// ---------------------------------------------------------------------
// Patient activity
// ---------------------------------------------------------------------

// 18. Add a note
db.patient_activity.insertOne({
  patient_id: "a0000000-0000-4000-8000-000000000001",
  activity_type: "NOTE",
  description: "Prefers morning visits",
  actor: {
    staff_id: "2263ae0f-239b-472a-8507-7c7f4760a952",
    name: "Hospital Admin",
    role: "ADMIN",
  },
  created_at: ISODate("2026-12-24T21:10:22.765Z"),
  _id: ObjectId("6b2d8a3e0bddb5835bac43da"),
});

// 19. Change a note
db.patient_activity.findOne({ _id: ObjectId("6b2d8a3e0bddb5835bac43da") });

db.patient_activity.updateOne(
  { _id: ObjectId("6b2d8a3e0bddb5835bac43da") },
  {
    $set: {
      description: "Prefers evening visits",
      updated_at: ISODate("2026-12-24T21:10:22.812Z"),
    },
  },
);

// 20. Delete a note
db.patient_activity.deleteOne({ _id: ObjectId("6b2d8a3e0bddb5835bac43da") });

// ---------------------------------------------------------------------
// Analytics
// ---------------------------------------------------------------------

// 21. Most common diagnoses
db.medical_records.aggregate([
  { $group: { _id: "$diagnosis", total: { $sum: 1 } } },
  { $sort: { total: -1, _id: 1 } },
  { $limit: 8 },
]);

// 22. Most prescribed medicines
db.prescriptions.aggregate([
  { $unwind: "$medications" },
  { $group: { _id: "$medications.name", total: { $sum: 1 } } },
  { $sort: { total: -1, _id: 1 } },
  { $limit: 8 },
]);

// 23. Doctor workload
db.medical_records.aggregate([{ $group: { _id: "$doctor_id", total: { $sum: 1 } } }]);

db.prescriptions.aggregate([{ $group: { _id: "$doctor_id", total: { $sum: 1 } } }]);

// 24. Patients per diagnosis and age group
db.medical_records.aggregate([
  { $group: { _id: "$patient_id", diagnoses: { $addToSet: "$diagnosis" } } },
]);

// ---------------------------------------------------------------------
// Delete a patient (both databases)
// ---------------------------------------------------------------------

// 25. Delete a patient who has no invoices
//    This patient was made for the example, so nothing is found here.
db.medical_records.deleteMany({ patient_id: "e00aa573-c3bd-41b7-8ae1-98456396ab9e" });

db.prescriptions.deleteMany({ patient_id: "e00aa573-c3bd-41b7-8ae1-98456396ab9e" });

db.lab_reports.deleteMany({ patient_id: "e00aa573-c3bd-41b7-8ae1-98456396ab9e" });

db.patient_activity.deleteMany({ patient_id: "e00aa573-c3bd-41b7-8ae1-98456396ab9e" });

// ---------------------------------------------------------------------
// A doctor is logged in
// ---------------------------------------------------------------------

// 26. Which patients may Dr. Amina Yusuf see?
db.medical_records.distinct("patient_id", {
  doctor_id: "d0000000-0000-4000-8000-000000000001",
});
