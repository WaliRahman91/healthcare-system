// =====================================================================
// MongoDB examples for learning and for the viva.
// Paste them one at a time into the shell in MongoDB Compass (">_"), after
// typing:  use healthcare_db
// Or run the whole file:
//   mongosh "mongodb://localhost:27017/healthcare_db" queries.js
// =====================================================================

const PATIENT_ID = "a0000000-0000-4000-8000-000000000001"; // Sara Ahmed
const DOCTOR_ID = "d0000000-0000-4000-8000-000000000001"; // Dr. Amina Yusuf

// 1. insertOne : add a document with an array and an embedded document
const inserted = db.medical_records.insertOne({
  patient_id: PATIENT_ID,
  doctor_id: DOCTOR_ID,
  visit_date: new Date(),
  diagnosis: "Example diagnosis",
  symptoms: ["Fever", "Cough"],
  doctor_notes: "Patient advised to rest",
  vitals: { temperature: 38, blood_pressure: "120/80", heart_rate: 85 },
});
printjson(inserted);

// 2. findOne : read one document by its _id
printjson(db.medical_records.findOne({ _id: inserted.insertedId }));

// 3. updateOne : $set changes only the named fields.
//    Dot notation reaches inside the embedded document.
printjson(
  db.medical_records.updateOne(
    { _id: inserted.insertedId },
    { $set: { "vitals.temperature": 37.2, doctor_notes: "Fever is falling" } }
  )
);

// 4. deleteOne : remove the example again
printjson(db.medical_records.deleteOne({ _id: inserted.insertedId }));

// 5. find + sort + projection : one patient's history, newest first
printjson(
  db.medical_records
    .find({ patient_id: PATIENT_ID }, { diagnosis: 1, visit_date: 1, _id: 0 })
    .sort({ visit_date: -1 })
    .toArray()
);

// 6. Filter inside an embedded document : heart rate above 100
printjson(
  db.medical_records
    .find({ "vitals.heart_rate": { $gt: 100 } }, { diagnosis: 1, "vitals.heart_rate": 1 })
    .toArray()
);

// 7. Filter on an array : records that contain the symptom "Fever"
print("With fever: " + db.medical_records.countDocuments({ symptoms: "Fever" }));

// 8. Filter on an array of documents : any result flagged HIGH
printjson(
  db.lab_reports.find({ "results.flag": "HIGH" }, { test_name: 1, patient_id: 1 }).toArray()
);

// 9. Aggregation : the most common diagnoses ($group works like GROUP BY)
printjson(
  db.medical_records
    .aggregate([
      { $group: { _id: "$diagnosis", total: { $sum: 1 } } },
      { $sort: { total: -1, _id: 1 } },
      { $limit: 5 },
    ])
    .toArray()
);

// 10. $unwind : one row per medicine, then count each medicine
printjson(
  db.prescriptions
    .aggregate([
      { $unwind: "$medications" },
      { $group: { _id: "$medications.name", total: { $sum: 1 } } },
      { $sort: { total: -1, _id: 1 } },
      { $limit: 5 },
    ])
    .toArray()
);

// 11. $lookup : follow a reference between two MongoDB collections.
//     It cannot reach PostgreSQL. That join is done by the backend.
printjson(
  db.prescriptions
    .aggregate([
      { $match: { patient_id: PATIENT_ID } },
      {
        $lookup: {
          from: "medical_records",
          localField: "medical_record_id",
          foreignField: "_id",
          as: "record",
        },
      },
      { $project: { "medications.name": 1, "record.diagnosis": 1 } },
    ])
    .toArray()
);

// 12. Validation : this insert should FAIL because diagnosis is missing
try {
  db.medical_records.insertOne({ patient_id: PATIENT_ID, doctor_id: DOCTOR_ID });
} catch (error) {
  print("Rejected as expected: " + error.message);
}
