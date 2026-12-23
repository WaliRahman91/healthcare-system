# Database explanation

![Tables, collections and how they are connected](er_diagram.svg)

## 1. PostgreSQL

The tables are created by `database/sql/schema.sql`.

### The seven tables

| Table | One row is | Important rules |
|---|---|---|
| `departments` | A hospital department | The name is unique |
| `staff` | An employee, with or without a login | The email is unique, the role is ADMIN, DOCTOR or STAFF |
| `doctors` | The extra details of a staff member who is a doctor | One row per staff member at most |
| `patients` | A person who receives care | A date of birth cannot be in the future |
| `appointments` | One patient meets one doctor at one time | No two active appointments for a doctor at the same time |
| `invoices` | A bill for a patient | The amount is more than zero |
| `payments` | Money received for one invoice | The amount is more than zero |

### Relationships

| Relationship | Type | How it is made |
|---|---|---|
| department to staff | One to many | `staff.department_id` |
| staff to doctor | One to one | `doctors.staff_id` is a foreign key and also UNIQUE |
| patient to doctor | Many to many | `appointments` holds both ids |
| patient to invoice | One to many | `invoices.patient_id` |
| appointment to invoice | One to one, optional | `invoices.appointment_id` is UNIQUE and may be NULL |
| invoice to payment | One to many | `payments.invoice_id` |

### Constraints

| Constraint | Example in this project | What it prevents |
|---|---|---|
| PRIMARY KEY | `patients.patient_id` | Two rows with the same identity |
| FOREIGN KEY | `appointments.patient_id` | An appointment for a patient who does not exist |
| NOT NULL | `patients.full_name` | A missing value |
| UNIQUE | `staff.email` | Two accounts with one email |
| CHECK | `payments.amount > 0` | A value that makes no sense |
| DEFAULT | `appointments.status` is `'SCHEDULED'` | Nothing: it fills in a value that was not given |

### What happens on delete

| Rule | Where | Effect |
|---|---|---|
| CASCADE | patient to appointments | Deleting a patient deletes their appointments |
| RESTRICT | patient to invoices | A patient with invoices cannot be deleted, so billing history is kept |
| RESTRICT | doctor to appointments | A doctor with appointments cannot be deleted |
| SET NULL | appointment to invoice | The invoice stays, without its appointment |

### Normalization

- **First normal form:** every column holds one value. Several payments are several rows, not a list in one column.
- **Second normal form:** every table has a primary key of one column, so no column can depend on only a part of the key.
- **Third normal form:** a column depends only on the key of its own table. Two examples:
  - A doctor's name, email and department are stored in `staff` only. `doctors` does not repeat them.
  - An invoice has no column for the paid amount or the status. Both are calculated from `payments`, so they can never be wrong.

### Why UUID

A UUID is a long random identifier such as `a0000000-0000-4000-8000-000000000001`. (The sample data uses simple ones that are easy to recognise. New rows get random ones.) The same value identifies a patient in both databases, and it does not reveal how many patients exist. People need something shorter, so patients also have a `patient_number` such as 1001.

### Indexes

An index finds rows without reading the whole table, like the index of a book. PostgreSQL creates one for each PRIMARY KEY and UNIQUE column. Foreign keys do not get one automatically, so `schema.sql` adds indexes for those that are searched often.

One index is special:

```sql
CREATE UNIQUE INDEX uq_appointments_doctor_slot
    ON appointments (doctor_id, scheduled_at)
    WHERE status <> 'CANCELLED';
```

It prevents a double booking, and it ignores cancelled appointments so that their time can be used again. It compares only the start time. An appointment at 09:00 and one at 09:15 are both accepted, even if the first takes 30 minutes.

### CRUD in SQL and in the backend

| Operation | SQL | SQLAlchemy in the backend |
|---|---|---|
| Create | `INSERT INTO patients (...) VALUES (...)` | `db.add(Patient(...))` then `db.commit()` |
| Read | `SELECT ... WHERE patient_id = ...` | `db.get(Patient, patient_id)` |
| Update | `UPDATE patients SET phone = ...` | `patient.phone = ...` then `db.commit()` |
| Delete | `DELETE FROM patients WHERE ...` | `db.delete(patient)` then `db.commit()` |

SQLAlchemy writes the SQL and sends values separately from it. This prevents SQL injection. The reports in `analytics_service.py` use SQL that is written out in full.

### A JOIN, step by step

```sql
SELECT a.scheduled_at, p.full_name AS patient, s.full_name AS doctor
FROM appointments a
JOIN patients p  ON p.patient_id  = a.patient_id
JOIN doctors doc ON doc.doctor_id = a.doctor_id
JOIN staff s     ON s.staff_id    = doc.staff_id
WHERE a.status = 'SCHEDULED'
ORDER BY a.scheduled_at;
```

1. Start with the appointments.
2. Find the patient of each appointment.
3. Find the doctor, and then the staff row that holds the doctor's name.
4. Keep only scheduled appointments, and sort them by time.

More examples with GROUP BY, COUNT, SUM, AVG, HAVING and a transaction are in `database/sql/queries.sql`.

## 2. MongoDB

The collections are created by `database/nosql/collections.js`.

| Collection | One document is | Flexible part |
|---|---|---|
| `medical_records` | One visit | `additional_findings` is different for each speciality |
| `prescriptions` | Medicines ordered together | `medications` is a list of any length |
| `lab_reports` | One test | `results` has different parameters for each test |
| `patient_activity` | One event or note | `details` is different for each type of event |

### A real document

```js
{
  _id: ObjectId("650000000000000000000005"),
  patient_id: "a0000000-0000-4000-8000-000000000007",   // reference to PostgreSQL
  doctor_id: "d0000000-0000-4000-8000-000000000006",    // reference to PostgreSQL
  diagnosis: "Medial meniscus tear",
  symptoms: ["Knee pain", "Swelling", "Locking"],       // array
  vitals: {                                             // embedded document
    temperature: 36.6, blood_pressure: "126/80", heart_rate: 72, weight_kg: 84
  },
  additional_findings: {                                // only for this speciality
    affected_joint: "Right knee",
    mri: "Partial tear of the medial meniscus",
    range_of_motion_degrees: 95
  }
}
```

In SQL, `affected_joint` would need a column that is empty for almost every other patient, or extra tables.

### Embedding and referencing

| | Embedding | Referencing |
|---|---|---|
| Meaning | Store the data inside the document | Store only an id |
| Example | `vitals` and `medications` | `patient_id`, `doctor_id`, `medical_record_id` |
| Used when | The data is always read together and belongs to one document | The data exists on its own and is used in many places |

### Operations

| Operation | In the backend (PyMongo) | In MongoDB Shell |
|---|---|---|
| Create | `insert_one(document)` | `insertOne(document)` |
| Read one | `find_one({"_id": id})` | `findOne({_id: id})` |
| Read many | `find(filter).sort("visit_date", -1)` | `find(filter).sort({visit_date: -1})` |
| Update | `update_one({"_id": id}, {"$set": changes})` | `updateOne(...)` |
| Delete | `delete_one({"_id": id})` | `deleteOne(...)` |

### Aggregation

An aggregation sends documents through several stages. Each stage receives the result of the one before.

```js
db.prescriptions.aggregate([
  { $unwind: "$medications" },                                    // one row for each medicine
  { $group: { _id: "$medications.name", total: { $sum: 1 } } },   // like GROUP BY and COUNT
  { $sort: { total: -1, _id: 1 } },                               // like ORDER BY
  { $limit: 8 }
])
```

### Validation

MongoDB is flexible, but not without rules. Each collection has a `$jsonSchema` validator with the fields that every document must have. A medical record without a diagnosis is refused. Other fields are allowed. The backend also checks each request with Pydantic before it reaches MongoDB.

## 3. Hybrid integration

### The link

Both databases store the same UUID:

```text
PostgreSQL  patients.patient_id          a0000000-0000-4000-8000-000000000001
MongoDB     medical_records.patient_id  "a0000000-0000-4000-8000-000000000001"
```

This is **not a foreign key**. PostgreSQL cannot see MongoDB, and MongoDB cannot see PostgreSQL. The backend does the work that a foreign key would do. All of it is in `backend/services/hybrid_service.py`.

### The hybrid operations

| Operation | PostgreSQL | MongoDB | Function |
|---|---|---|---|
| Full patient profile | Details, appointments, bills | Records, prescriptions, reports, activity | `get_full_profile` |
| Check a reference | Do the patient and doctor exist? | Then write the document | `ensure_patient`, `ensure_doctor` |
| List with names | Names for all ids in one query | Filtered and sorted documents | `find_documents`, `add_names` |
| Search | Ids of patients whose name matches | Documents with these ids or a matching text | `find_documents` |
| Access of a doctor | Patients with an appointment | Patients with a record by this doctor | `visible_patient_ids` |
| Finish a visit | Set the appointment to COMPLETED | Insert the medical record | `create_medical_record` |
| Delete a patient | Delete patient and appointments | Delete all documents of the patient | `delete_patient` |
| Delete an appointment | Delete the row | Remove its id from medical records | `delete_appointment` |
| Delete a doctor | Appointments block it | Documents block it | `delete_doctor` |
| Doctor workload report | Count appointments | Count records and prescriptions | `get_doctor_workload` |
| Diagnoses by age group | Calculate ages | Group diagnoses | `get_diagnoses_by_age` |

### Example: the full profile

```python
patient = ensure_patient(db, patient_id)                                       # PostgreSQL

by_patient = {"patient_id": str(patient_id)}
records = list(medical_records.find(by_patient).sort("visit_date", -1))        # MongoDB
medicines = list(prescriptions.find(by_patient).sort("issued_at", -1))         # MongoDB
reports = list(lab_reports.find(by_patient).sort("ordered_at", -1))            # MongoDB

return {"patient": patient, "medical_records": records, ...}                   # one answer
```

This is a shortened version of `get_full_profile`.

### Keeping both databases consistent

A PostgreSQL transaction cannot include MongoDB. If one write works and the other fails, the databases would disagree. The backend reduces this risk in two ways.

**Undoing the first write** (`create_medical_record`):

1. Insert the medical record in MongoDB.
2. Set the appointment to COMPLETED in PostgreSQL.
3. If step 2 fails, delete the document from step 1. This is called a *compensating action*.

**Checking first, making it final last** (`delete_patient`):

1. Send the DELETE to PostgreSQL, but do not commit yet. If the patient has invoices, PostgreSQL refuses and nothing has changed.
2. Delete the documents in MongoDB.
3. Commit in PostgreSQL.

A small risk remains. If the server stops exactly between steps 2 and 3, the documents are gone but the patient still exists. Large systems use further techniques for this, such as an outbox table or a saga.
