// =====================================================================
// Smart Healthcare Data Management System : MongoDB collections
// ---------------------------------------------------------------------
// Run with:  mongosh "mongodb://localhost:27017/healthcare_db" collections.js
//
// WARNING: this script drops and recreates the four collections.
//
// patient_id and doctor_id hold the UUIDs of rows in PostgreSQL. MongoDB
// cannot enforce that link, so the FastAPI backend checks it on each write.
//
// Each validator lists only the fields every document must have. Any other
// field is still allowed, which keeps the documents flexible.
// =====================================================================

const UUID_TEXT = {
  bsonType: "string",
  pattern: "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$",
};

["medical_records", "prescriptions", "lab_reports", "patient_activity"].forEach(
  (name) => db.getCollection(name).drop()
);

// 1. medical_records : one document per consultation
db.createCollection("medical_records", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["patient_id", "doctor_id", "diagnosis", "symptoms", "visit_date"],
      properties: {
        patient_id: UUID_TEXT,
        doctor_id: UUID_TEXT,
        diagnosis: { bsonType: "string", minLength: 1 },
        symptoms: { bsonType: "array", items: { bsonType: "string" } },
        visit_date: { bsonType: "date" },
        vitals: { bsonType: "object" },              // embedded document
        additional_findings: { bsonType: "object" }, // free-form per speciality
      },
    },
  },
});

// 2. prescriptions : medicines are embedded as an array of documents
db.createCollection("prescriptions", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["patient_id", "doctor_id", "medications", "status", "issued_at"],
      properties: {
        patient_id: UUID_TEXT,
        doctor_id: UUID_TEXT,
        medications: {
          bsonType: "array",
          minItems: 1,
          items: {
            bsonType: "object",
            required: ["name", "dosage", "frequency"],
          },
        },
        status: { enum: ["ACTIVE", "COMPLETED", "CANCELLED"] },
        issued_at: { bsonType: "date" },
      },
    },
  },
});

// 3. lab_reports : every test type returns a different set of results
db.createCollection("lab_reports", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["patient_id", "doctor_id", "test_name", "status", "results", "ordered_at"],
      properties: {
        patient_id: UUID_TEXT,
        doctor_id: UUID_TEXT,
        test_name: { bsonType: "string", minLength: 1 },
        status: { enum: ["PENDING", "COMPLETED"] },
        results: { bsonType: "array", items: { bsonType: "object" } },
        ordered_at: { bsonType: "date" },
      },
    },
  },
});

// 4. patient_activity : a timeline of system entries and notes
db.createCollection("patient_activity", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["patient_id", "activity_type", "description", "created_at"],
      properties: {
        patient_id: UUID_TEXT,
        activity_type: { bsonType: "string" },
        description: { bsonType: "string" },
        created_at: { bsonType: "date" },
      },
    },
  },
});

// Indexes match the way the backend reads each collection:
// "everything for this patient, newest first".
db.medical_records.createIndex({ patient_id: 1, visit_date: -1 });
db.medical_records.createIndex({ doctor_id: 1 });
db.prescriptions.createIndex({ patient_id: 1, issued_at: -1 });
db.prescriptions.createIndex({ doctor_id: 1 });
db.lab_reports.createIndex({ patient_id: 1, ordered_at: -1 });
db.lab_reports.createIndex({ doctor_id: 1 });
db.patient_activity.createIndex({ patient_id: 1, created_at: -1 });

print("Created collections: " + db.getCollectionNames().sort().join(", "));
