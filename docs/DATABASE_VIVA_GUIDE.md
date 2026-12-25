# Database code explanation and viva guide

This guide explains the SQL and MongoDB code that is really used in the project. It does not explain the JavaScript around the queries. Code blocks with a file name are copied from that file. The results in section D were measured on copies of the sample databases.

**How to study**

1. Read section A and B with the project open next to you.
2. Load the sample data, then try the examples in pgAdmin and in MongoDB Compass.
3. Cover the answers in section D, and say what happens before you look.
4. Write the exercises in section E by hand. The answers are at the end.
5. Practise with a copy. Put `BEGIN;` before an SQL experiment and `ROLLBACK;` after it, and nothing changes.

![Tables, collections and how they are connected](er_diagram.svg)

## Section A: SQL

### A1. The tables and every column

PK means primary key and FK means foreign key. A column without NOT NULL may be empty.


#### departments

| Column | Type | Rules | Meaning |
|---|---|---|---|
| `department_id` | UUID | PK, DEFAULT gen_random_uuid() | Identity of the department |
| `name` | VARCHAR(100) | UNIQUE, NOT NULL | Name, for example Cardiology |
| `location` | VARCHAR(100) | NOT NULL | Building and floor |
| `phone` | VARCHAR(30) | may be NULL | Phone number |
| `description` | TEXT | may be NULL | Short explanation |
| `created_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | When the row was added |

#### staff

| Column | Type | Rules | Meaning |
|---|---|---|---|
| `staff_id` | UUID | PK, DEFAULT gen_random_uuid() | Identity of the employee |
| `department_id` | UUID | FK | Where the person works. NULL if none |
| `full_name` | VARCHAR(120) | NOT NULL | Name |
| `email` | VARCHAR(255) | UNIQUE, NOT NULL | Used to log in. Always lowercase |
| `phone` | VARCHAR(30) | may be NULL | Phone number |
| `job_title` | VARCHAR(80) | NOT NULL | For example Head Nurse |
| `role` | VARCHAR(10) | NOT NULL, DEFAULT 'STAFF' | ADMIN, DOCTOR or STAFF |
| `password_hash` | VARCHAR(100) | may be NULL | bcrypt hash. NULL means no login |
| `is_active` | BOOLEAN | NOT NULL, DEFAULT true | FALSE blocks the login |
| `created_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | When the row was added |

#### doctors

| Column | Type | Rules | Meaning |
|---|---|---|---|
| `doctor_id` | UUID | PK, DEFAULT gen_random_uuid() | Identity of the doctor, also stored in MongoDB |
| `staff_id` | UUID | FK, UNIQUE, NOT NULL | The staff row with name and email |
| `specialization` | VARCHAR(100) | NOT NULL | Medical field |
| `license_number` | VARCHAR(50) | UNIQUE, NOT NULL | Official licence |
| `consultation_fee` | NUMERIC(10,2) | NOT NULL, DEFAULT 0 | Price of a visit |
| `years_of_experience` | SMALLINT | NOT NULL, DEFAULT 0 | 0 to 70 |

#### patients

| Column | Type | Rules | Meaning |
|---|---|---|---|
| `patient_id` | UUID | PK, DEFAULT gen_random_uuid() | Identity of the patient, also stored in MongoDB |
| `patient_number` | INTEGER | UNIQUE, NOT NULL, IDENTITY | Short number for people, from 1001 |
| `full_name` | VARCHAR(120) | NOT NULL | Name |
| `date_of_birth` | DATE | NOT NULL | From 1900 until today |
| `gender` | VARCHAR(10) | NOT NULL | Female, Male or Other |
| `blood_group` | VARCHAR(3) | may be NULL | One of eight groups, or unknown |
| `phone` | VARCHAR(30) | NOT NULL | Phone number |
| `email` | VARCHAR(255) | UNIQUE | Email, if there is one |
| `address` | TEXT | may be NULL | Home address |
| `emergency_contact_name` | VARCHAR(120) | may be NULL | Who to call |
| `emergency_contact_phone` | VARCHAR(30) | may be NULL | Number to call |
| `created_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | When the patient was registered |

#### appointments

| Column | Type | Rules | Meaning |
|---|---|---|---|
| `appointment_id` | UUID | PK, DEFAULT gen_random_uuid() | Identity of the appointment |
| `patient_id` | UUID | FK, NOT NULL | Which patient |
| `doctor_id` | UUID | FK, NOT NULL | Which doctor |
| `scheduled_at` | TIMESTAMPTZ | NOT NULL | Start, with timezone |
| `duration_minutes` | SMALLINT | NOT NULL, DEFAULT 30 | 5 to 240 |
| `reason` | VARCHAR(255) | NOT NULL | Why the patient comes |
| `status` | VARCHAR(10) | NOT NULL, DEFAULT 'SCHEDULED' | SCHEDULED, COMPLETED, CANCELLED or NO_SHOW |
| `created_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | When it was booked |

#### invoices

| Column | Type | Rules | Meaning |
|---|---|---|---|
| `invoice_id` | UUID | PK, DEFAULT gen_random_uuid() | Identity of the invoice |
| `invoice_number` | INTEGER | UNIQUE, NOT NULL, IDENTITY | Short number for people, from 5001 |
| `patient_id` | UUID | FK, NOT NULL | Who has to pay |
| `appointment_id` | UUID | FK, UNIQUE | The visit it is for, if any |
| `description` | VARCHAR(255) | NOT NULL | What it is for |
| `amount` | NUMERIC(10,2) | NOT NULL | Total to pay, more than 0 |
| `issued_on` | DATE | NOT NULL, DEFAULT CURRENT_DATE | Date of the invoice |
| `due_on` | DATE | NOT NULL, DEFAULT (CURRENT_DATE + 14) | Pay before this date |

#### payments

| Column | Type | Rules | Meaning |
|---|---|---|---|
| `payment_id` | UUID | PK, DEFAULT gen_random_uuid() | Identity of the payment |
| `invoice_id` | UUID | FK, NOT NULL | Which invoice is paid |
| `amount` | NUMERIC(10,2) | NOT NULL | Money received, more than 0 |
| `method` | VARCHAR(15) | NOT NULL, DEFAULT 'CASH' | CASH, CARD, BANK_TRANSFER or INSURANCE |
| `paid_at` | TIMESTAMPTZ | NOT NULL, DEFAULT now() | When it was paid |


### A2. Data types

| Type | Used for | Why |
|---|---|---|
| UUID | Ids | Unique in both databases |
| VARCHAR(n) | Names, emails | Text with a maximum length |
| TEXT | Address, description | Text without a limit |
| INTEGER IDENTITY | `patient_number` | The database counts up by itself |
| SMALLINT | Minutes, years | Small whole numbers |
| NUMERIC(10, 2) | Money | Exact, with two decimal places |
| DATE | Birthday, due date | A day without a time |
| TIMESTAMPTZ | Appointments | An exact moment, with timezone |
| BOOLEAN | `is_active` | TRUE or FALSE |

### A3. Keys and constraints

| Constraint | Example | What it prevents |
|---|---|---|
| PRIMARY KEY | `patients.patient_id` | Two rows with the same identity |
| FOREIGN KEY | `appointments.patient_id` | An appointment for a patient who does not exist |
| NOT NULL | `patients.full_name` | A missing value |
| UNIQUE | `staff.email` | Two accounts with one email |
| CHECK | `payments.amount > 0` | A value that makes no sense |
| DEFAULT | `appointments.status` | Nothing. It fills in a value that was not given. |

### A4. Relationships

| Relationship | Type | Made with |
|---|---|---|
| Department to staff | One to many | `staff.department_id` |
| Staff to doctor | One to one | `doctors.staff_id`, a foreign key that is also UNIQUE |
| Patient to doctor | Many to many | `appointments`, which holds both ids |
| Patient to invoice | One to many | `invoices.patient_id` |
| Appointment to invoice | One to one, optional | `invoices.appointment_id`, UNIQUE, may be NULL |
| Invoice to payment | One to many | `payments.invoice_id` |

### A5. Normalization

- **First normal form:** one value in each column. Two payments are two rows, not a list in one column.
- **Second normal form:** each column depends on the whole key. Here every key has only one column.
- **Third normal form:** each column depends only on the key of its own table. The name of a doctor is in `staff` and not again in `doctors` or `appointments`. The paid amount of an invoice is calculated and not stored.

### A6. INSERT, UPDATE and DELETE

File: `database/sql/queries.sql`

```sql
INSERT INTO patients (full_name, date_of_birth, gender, blood_group, phone)
VALUES ('Example Patient', '1990-01-15', 'Male', 'O+', '555-0999')
RETURNING patient_id, patient_number;
```

RETURNING shows the values that the database created.

File: `database/sql/queries.sql`

```sql
UPDATE patients
SET phone = '555-0888'
WHERE full_name = 'Example Patient';
```

File: `database/sql/queries.sql`

```sql
DELETE FROM patients
WHERE full_name = 'Example Patient';
```


### A7. SELECT, WHERE and ORDER BY

File: `database/sql/queries.sql`

```sql
SELECT full_name, date_of_birth
FROM patients
WHERE gender = 'Female'
  AND date_of_birth > DATE '1990-12-31';
```

File: `database/sql/queries.sql`

```sql
SELECT patient_number, full_name, gender, phone
FROM patients
ORDER BY full_name;
```


### A8. JOIN

File: `database/sql/queries.sql`

```sql
SELECT a.scheduled_at,
       p.full_name AS patient,
       s.full_name AS doctor,
       d.name      AS department,
       a.reason
FROM appointments a
JOIN patients    p   ON p.patient_id    = a.patient_id
JOIN doctors     doc ON doc.doctor_id   = a.doctor_id
JOIN staff       s   ON s.staff_id      = doc.staff_id
JOIN departments d   ON d.department_id = s.department_id
WHERE a.status = 'SCHEDULED'
ORDER BY a.scheduled_at;
```


| Line | What it does |
|---|---|
| `FROM appointments a` | Starts with the appointments. `a` is a short name. |
| `JOIN patients p ON ...` | Finds the patient of each appointment |
| `JOIN doctors doc ON ...` | Finds the doctor |
| `JOIN staff s ON ...` | Finds the staff row with the doctor's name |
| `JOIN departments d ON ...` | Finds the department |
| `WHERE a.status = 'SCHEDULED'` | Keeps only planned appointments |
| `ORDER BY a.scheduled_at` | Earliest first |

### A9. GROUP BY and aggregate functions

| Function | Result |
|---|---|
| COUNT | Number of rows |
| SUM | Total |
| AVG | Average |

File: `database/sql/queries.sql`

```sql
SELECT status, COUNT(*) AS total
FROM appointments
GROUP BY status
ORDER BY total DESC;
```

File: `database/sql/queries.sql`

```sql
SELECT to_char(paid_at, 'YYYY-MM') AS month,
       SUM(amount)                 AS received
FROM payments
GROUP BY to_char(paid_at, 'YYYY-MM')
ORDER BY month;
```

File: `database/sql/queries.sql`

```sql
SELECT d.name,
       COUNT(*)                            AS doctors,
       ROUND(AVG(doc.consultation_fee), 2) AS average_fee
FROM departments d
JOIN staff   s   ON s.department_id = d.department_id
JOIN doctors doc ON doc.staff_id    = s.staff_id
GROUP BY d.name
HAVING AVG(doc.consultation_fee) > 75
ORDER BY average_fee DESC;
```


### A10. Indexes

File: `database/sql/schema.sql`

```sql
CREATE INDEX idx_staff_department       ON staff (department_id);
CREATE INDEX idx_patients_name          ON patients (full_name);
CREATE INDEX idx_appointments_patient   ON appointments (patient_id);
CREATE INDEX idx_appointments_scheduled ON appointments (scheduled_at);
CREATE INDEX idx_invoices_patient       ON invoices (patient_id);
CREATE INDEX idx_payments_invoice       ON payments (invoice_id);

-- A partial UNIQUE index: one doctor cannot have two active appointments
-- starting at the same time. Cancelled appointments free the slot again.
CREATE UNIQUE INDEX uq_appointments_doctor_slot
    ON appointments (doctor_id, scheduled_at)
    WHERE status <> 'CANCELLED';
```

The first six indexes make searches and joins faster. The last one is a rule: no doctor has two active appointments that start at the same time.

## Section B: MongoDB

### B1. The words

| Word | Meaning | Similar in SQL |
|---|---|---|
| Database | `healthcare_db` | Database |
| Collection | `medical_records` | Table |
| Document | One medical record | Row |
| Field | `diagnosis` | Column |
| `_id` with ObjectId | Identifies a document. MongoDB creates it. | Primary key |

### B2. The collections and their fields

| Collection | Fields |
|---|---|
| `medical_records` | `patient_id`, `doctor_id`, `appointment_id` (optional), `visit_date`, `diagnosis`, `symptoms` (array), `doctor_notes`, `vitals` (embedded), `additional_findings` (embedded, free), `created_at`, `updated_at` |
| `prescriptions` | `patient_id`, `doctor_id`, `medical_record_id` (optional), `medications` (array of documents), `status`, `notes`, `issued_at`, `updated_at` |
| `lab_reports` | `patient_id`, `doctor_id`, `test_name`, `category`, `status`, `results` (array of documents), `remarks`, `ordered_at`, `reported_at`, `updated_at` |
| `patient_activity` | `patient_id`, `activity_type`, `description`, `actor` (embedded), `details` (embedded, free), `created_at`, `updated_at` |

### B3. CRUD in the shell

File: `database/nosql/queries.js`

```js
const inserted = db.medical_records.insertOne({
  patient_id: PATIENT_ID,
  doctor_id: DOCTOR_ID,
  visit_date: new Date(),
  diagnosis: "Example diagnosis",
  symptoms: ["Fever", "Cough"],
  doctor_notes: "Patient advised to rest",
  vitals: { temperature: 38, blood_pressure: "120/80", heart_rate: 85 },
});
```

File: `database/nosql/queries.js`

```js
printjson(db.medical_records.findOne({ _id: inserted.insertedId }));
```

File: `database/nosql/queries.js`

```js
printjson(
  db.medical_records.updateOne(
    { _id: inserted.insertedId },
    { $set: { "vitals.temperature": 37.2, doctor_notes: "Fever is falling" } }
  )
);
```

File: `database/nosql/queries.js`

```js
printjson(db.medical_records.deleteOne({ _id: inserted.insertedId }));
```


The backend sends exactly these commands. It uses mongoose only to open the connection.

### B4. Filtering and sorting

File: `database/nosql/queries.js`

```js
printjson(
  db.medical_records
    .find({ patient_id: PATIENT_ID }, { diagnosis: 1, visit_date: 1, _id: 0 })
    .sort({ visit_date: -1 })
    .toArray()
);
```

The first `{ }` is the filter. The second one is the projection: 1 shows a field and 0 hides it.

File: `database/nosql/queries.js`

```js
    .find({ "vitals.heart_rate": { $gt: 100 } }, { diagnosis: 1, "vitals.heart_rate": 1 })
```


| Filter | Finds |
|---|---|
| `{ symptoms: "Fever" }` | Documents whose array contains Fever |
| `{ "vitals.heart_rate": { $gt: 100 } }` | A value inside an embedded document |
| `{ "results.flag": "HIGH" }` | A value inside an array of documents |

### B5. Embedding and referencing

| | Embedding | Referencing |
|---|---|---|
| Meaning | The data is inside the document | Only an id is stored |
| Example | `vitals`, `medications`, `results` | `patient_id`, `medical_record_id` |
| Advantage | One read is enough | A change happens in one place |
| Use it when | The data belongs to one document | The data exists on its own |

### B6. Aggregation

File: `database/nosql/website_queries.js`

```js
db.prescriptions.aggregate([
  { $unwind: "$medications" },
  { $group: { _id: "$medications.name", total: { $sum: 1 } } },
  { $sort: { total: -1, _id: 1 } },
  { $limit: 8 },
]);
```


| Stage | What it does | In SQL |
|---|---|---|
| `$unwind` | Makes one document for each medicine | A join with a detail table |
| `$group` | Groups by name and adds 1 each time | GROUP BY and COUNT |
| `$sort` | Highest total first | ORDER BY |
| `$limit` | Only the first eight | LIMIT |

### B7. Rules with a validator

File: `database/nosql/collections.js`

```js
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
```

`required` lists the fields that must exist. `properties` describes their types. Other fields are allowed.

## Section C: The queries behind the website

The backend contains the SQL and MongoDB queries as they are, without an ORM or models that write them. All of them are in two files that you can run yourself:

- `database/sql/website_queries.sql` for the Query Tool of pgAdmin 4
- `database/nosql/website_queries.js` for the MongoDB shell

While the website is running, the backend window also prints each query with its real values. Click a button, look at the window, and copy the query into pgAdmin.

In the backend, a value is written as `$1` or `$2`. PostgreSQL receives the values separately from the SQL text, so nobody can change the query by typing SQL into a form.

### C1. A list with search and pages

File: `database/sql/website_queries.sql`

```sql
SELECT *, COUNT(*) OVER () AS total
FROM patients
WHERE (full_name ILIKE '%ahmed%' OR patient_number::text LIKE '%ahmed%' OR phone ILIKE '%ahmed%' OR email ILIKE '%ahmed%')
ORDER BY full_name, patient_number
LIMIT 15 OFFSET 0;
```


| Part | Why it exists |
|---|---|
| `ILIKE '%ahmed%'` | Finds the text anywhere, in capital or small letters. `%` means any characters. |
| `patient_number::text` | Turns the number into text, so that it can be searched too |
| `OR` | One match is enough |
| `COUNT(*) OVER ()` | The number of all matching rows, although LIMIT returns only 15 |
| `LIMIT 15 OFFSET 0` | The first page. The second page has OFFSET 15. |

### C2. Add and change a patient

File: `database/sql/website_queries.sql`

```sql
INSERT INTO patients (full_name, date_of_birth, gender, blood_group, phone, email, address,
                      emergency_contact_name, emergency_contact_phone)
VALUES ('Ali Khan', '1999-04-02', 'Male', 'B+', '555-7000', NULL, NULL, NULL, NULL)
RETURNING *;
```

File: `database/sql/website_queries.sql`

```sql
UPDATE patients
SET full_name = 'Peter Novak', date_of_birth = '1963-06-16', gender = 'Male', blood_group = 'AB-', phone = '555-7001', email = 'peter.novak@mail.example',
    address = '101 Station Street', emergency_contact_name = 'Eva Novak', emergency_contact_phone = '555-0414'
WHERE patient_id = 'a0000000-0000-4000-8000-000000000014'
RETURNING *;
```


| Part | Why it exists |
|---|---|
| `INSERT INTO patients (...)` | Names the columns. `patient_id` and `patient_number` are missing, because PostgreSQL creates them. |
| `VALUES (...)` | One value for each column, in the same order |
| `SET` | The columns that change |
| `WHERE patient_id = ...` | Exactly one patient. The primary key is the safest filter. |
| `RETURNING *` | Returns the finished row, so no second query is needed |

### C3. Add a doctor in two tables

File: `database/sql/website_queries.sql`

```sql
INSERT INTO staff (full_name, email, phone, department_id, is_active, job_title, role, password_hash)
VALUES ('Dr. Nadia Rahimi', 'nadia.rahimi@hospital.example', NULL, 'b0000000-0000-4000-8000-000000000001', true, 'Doctor', 'DOCTOR', '(password hash)')
RETURNING staff_id;

INSERT INTO doctors (staff_id, specialization, license_number, consultation_fee, years_of_experience)
VALUES ((SELECT staff_id FROM staff WHERE email = 'nadia.rahimi@hospital.example'), 'Neurology', 'MED-7001', 90, 6)
RETURNING doctor_id;
```


A doctor needs a row in `staff` and a row in `doctors`. Both statements are between `BEGIN` and `COMMIT`. If the licence number already exists, the second INSERT fails and the first one is undone too.

### C4. Unpaid invoices

File: `database/sql/website_queries.sql`

```sql
WITH bills AS (
    SELECT i.invoice_id, i.invoice_number, i.patient_id, i.appointment_id, i.description,
           i.amount, i.issued_on, i.due_on,
           COALESCE(paid.total, 0)            AS amount_paid,
           i.amount - COALESCE(paid.total, 0) AS balance,
           CASE
               WHEN COALESCE(paid.total, 0) >= i.amount THEN 'PAID'
               WHEN COALESCE(paid.total, 0) > 0         THEN 'PARTLY_PAID'
               ELSE 'UNPAID'
           END AS payment_status
    FROM invoices i
    LEFT JOIN (
        SELECT invoice_id, SUM(amount) AS total
        FROM payments
        GROUP BY invoice_id
    ) paid ON paid.invoice_id = i.invoice_id
)
SELECT b.*, p.full_name AS patient_name, p.patient_number, COUNT(*) OVER () AS total
FROM bills b
JOIN patients p ON p.patient_id = b.patient_id
WHERE b.patient_id = 'a0000000-0000-4000-8000-000000000001'
ORDER BY b.issued_on DESC, b.invoice_number DESC
LIMIT 500 OFFSET 0;
```


| Part | Why it exists |
|---|---|
| `WITH bills AS (...)` | Gives a query a name, so that the next query can use it like a table |
| `SUM(amount) ... GROUP BY invoice_id` | Adds up the payments of each invoice |
| `LEFT JOIN` | Keeps invoices that have no payment |
| `COALESCE(paid.total, 0)` | Turns NULL into 0 |
| `CASE ... END` | Calculates the status. It is not stored, so it cannot be out of date. |

### C5. Add a payment

File: `database/sql/website_queries.sql`

```sql
BEGIN;
SELECT * FROM invoices WHERE invoice_id = 'f0000000-0000-4000-8000-000000000019' FOR UPDATE;

SELECT COUNT(*)                                       AS payment_count,
       COALESCE(SUM(amount), 0)                       AS amount_paid,
       100::numeric - COALESCE(SUM(amount), 0)         AS balance
FROM payments
WHERE invoice_id = 'f0000000-0000-4000-8000-000000000019';

INSERT INTO payments (invoice_id, amount, method) VALUES ('f0000000-0000-4000-8000-000000000019', 20, 'CARD');
COMMIT;
```


`FOR UPDATE` locks the invoice until the transaction ends. If two people pay the same invoice at once, the second one waits and then sees the new balance.

### C6. The full patient profile

This page reads both databases with the same `patient_id`. First PostgreSQL:

File: `database/sql/website_queries.sql`

```sql
SELECT a.appointment_id, a.patient_id, a.doctor_id, a.scheduled_at,
       a.duration_minutes, a.reason, a.status,
       p.full_name AS patient_name, p.patient_number,
       s.full_name AS doctor_name, d.name AS department_name
FROM appointments a
JOIN patients p         ON p.patient_id = a.patient_id
JOIN doctors doc        ON doc.doctor_id = a.doctor_id
JOIN staff s            ON s.staff_id = doc.staff_id
LEFT JOIN departments d ON d.department_id = s.department_id
WHERE a.patient_id = 'a0000000-0000-4000-8000-000000000001'
ORDER BY a.scheduled_at DESC;
```


Then MongoDB:

File: `database/nosql/website_queries.js`

```js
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
```


The backend puts the results together. There is no JOIN between the two databases.

### C7. A new medical record

The document is saved in MongoDB first:

File: `database/nosql/website_queries.js`

```js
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
```


Then the appointment is completed in PostgreSQL:

```sql
UPDATE appointments SET status = 'COMPLETED' WHERE appointment_id = '...';
```

If this UPDATE fails, the backend removes the document again:

```js
db.medical_records.deleteOne({ _id: ObjectId("...") });
```

This is called a compensating action. It is needed because a PostgreSQL transaction cannot include MongoDB.

### C8. Deleting without orphans

```sql
BEGIN;
DELETE FROM patients WHERE patient_id = '...';
```

```js
db.medical_records.deleteMany({ patient_id: "..." });
db.prescriptions.deleteMany({ patient_id: "..." });
db.lab_reports.deleteMany({ patient_id: "..." });
db.patient_activity.deleteMany({ patient_id: "..." });
```

```sql
COMMIT;
```

PostgreSQL goes first. If the patient has invoices, it refuses the DELETE and no document is touched.

File: `database/nosql/website_queries.js`

```js
db.prescriptions.updateMany(
  { medical_record_id: ObjectId("6b2d8a3e0bddb5835bac43ce") },
  { $unset: { medical_record_id: "" } },
);
```


`$unset` removes a field. Before a medical record is deleted, its prescriptions lose the reference to it.

| What is deleted | What happens to the rest |
|---|---|
| Patient without invoices | Appointments and all documents are deleted too |
| Patient with invoices | Refused |
| Doctor with appointments or documents | Refused. Deactivate the account instead. |
| Appointment | Its invoice and medical record stay, without the reference |
| Medical record | Its prescriptions stay, without the reference |
| Department with staff | Refused |

## Section D: What happens if I remove this?

There are 40 questions. Each one was tried on a copy of the real project, except where the answer describes a design choice.


### D1. Remove PRIMARY KEY

```sql
department_id  UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
```

| Question | Answer |
|---|---|
| What happens? | `departments` is created, but the next table, `staff`, is not. Its foreign key needs a unique column to point to. |
| Does an error occur? | Yes: `there is no unique constraint matching given keys for referenced table "departments"` |
| Does the result change? | The setup stops, so there is no database to use. |
| Is integrity affected? | Without a key, two rows could have the same id, and nothing could identify one row. |
| Correct alternative | Keep PRIMARY KEY. A UNIQUE constraint plus NOT NULL would also allow the foreign key. |

### D2. Remove the default UUID

```sql
patient_id               UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
```

| Question | Answer |
|---|---|
| What happens? | The table is created. An INSERT without a `patient_id` then fails, because the value is NULL. |
| Does an error occur? | Yes: `null value in column "patient_id" ... violates not-null constraint` |
| Does the result change? | No new patient can be added from the website. |
| Is integrity affected? | Not affected. The database refuses the row. |
| Correct alternative | Keep the default, or send a UUID with every INSERT. |

### D3. Remove a FOREIGN KEY

```sql
CONSTRAINT fk_appointments_patient  FOREIGN KEY (patient_id)
        REFERENCES patients (patient_id) ON DELETE CASCADE,
```

| Question | Answer |
|---|---|
| What happens? | An appointment for a patient who does not exist is accepted. |
| Does an error occur? | No, and that is the danger. |
| Does the result change? | In the test there were 36 appointments, but a JOIN with patients showed only 35. The orphan was invisible. |
| Is integrity affected? | Yes, it is broken: orphaned rows are possible. Deleting a patient also leaves their appointments behind. |
| Correct alternative | Keep the foreign key. A check in the backend alone can be bypassed, for example in pgAdmin. |

### D4. Remove ON DELETE CASCADE

```sql
REFERENCES patients (patient_id) ON DELETE CASCADE,
```

| Question | Answer |
|---|---|
| What happens? | The default rule is NO ACTION. A patient who has appointments can no longer be deleted. |
| Does an error occur? | Yes, on delete: `violates foreign key constraint "fk_appointments_patient" on table "appointments"` |
| Does the result change? | The website shows a conflict message (409) and keeps the patient. |
| Is integrity affected? | Still safe. It is only stricter. |
| Correct alternative | Keep CASCADE, or delete the appointments first and then the patient, in one transaction. |

### D5. Change RESTRICT to CASCADE for invoices

```sql
REFERENCES patients (patient_id) ON DELETE RESTRICT,
```

| Question | Answer |
|---|---|
| What happens? | Deleting a patient also deletes their invoices, and then the payments of these invoices. |
| Does an error occur? | No. |
| Does the result change? | In the test, deleting Sara Ahmed reduced 19 invoices to 17, and the payments fell from 1475 to 1320. |
| Is integrity affected? | The references stay valid, but the financial history is lost without a warning. |
| Correct alternative | Keep RESTRICT for data that must be kept. |

### D6. Remove ON DELETE SET NULL

```sql
REFERENCES appointments (appointment_id) ON DELETE SET NULL
```

| Question | Answer |
|---|---|
| What happens? | An appointment that has an invoice can no longer be deleted. |
| Does an error occur? | Yes, on delete: `violates foreign key constraint "fk_invoices_appointment"` |
| Does the result change? | With SET NULL the invoice stays and its `appointment_id` becomes NULL. Without it, the DELETE is refused. |
| Is integrity affected? | Still safe. |
| Correct alternative | Keep SET NULL, because an invoice is still valid without its appointment. |

### D7. Remove NOT NULL

```sql
full_name                VARCHAR(120)  NOT NULL,
```

| Question | Answer |
|---|---|
| What happens? | A patient without a name is accepted. |
| Does an error occur? | No. With NOT NULL the error is `null value in column "full_name"`. |
| Does the result change? | The list shows an empty name. The backend still protects the website, but not pgAdmin. |
| Is integrity affected? | Yes: required information can be missing. |
| Correct alternative | Keep NOT NULL for every value that must exist. |

### D8. Remove UNIQUE from the email

```sql
CONSTRAINT uq_staff_email      UNIQUE (email),
```

| Question | Answer |
|---|---|
| What happens? | Two staff members can have the same email. |
| Does an error occur? | No. |
| Does the result change? | The login reads one row by email. With two rows it is not defined which one it gets, so a correct password may be refused. |
| Is integrity affected? | Yes: an email no longer identifies one account. |
| Correct alternative | Keep UNIQUE. Checking first with SELECT is not enough, because two requests can check at the same moment. |

### D9. Remove UNIQUE from doctors.staff_id

```sql
CONSTRAINT uq_doctors_staff      UNIQUE (staff_id),
```

| Question | Answer |
|---|---|
| What happens? | One staff member can have two doctor rows. The relationship changes from one to one into one to many. |
| Does an error occur? | No. |
| Does the result change? | A JOIN of `staff` and `doctors` returns Dr. Amina Yusuf twice. |
| Is integrity affected? | Yes: one person has two doctor ids, and their records are split. |
| Correct alternative | Keep UNIQUE, or make `staff_id` the primary key of `doctors`. |

### D10. Remove a CHECK

```sql
CONSTRAINT ck_payments_amount  CHECK (amount > 0),
```

| Question | Answer |
|---|---|
| What happens? | A payment of -60 is accepted. |
| Does an error occur? | No. With CHECK the error is `violates check constraint "ck_payments_amount"`. |
| Does the result change? | Invoice 5001 of 60.00 was fully paid. After the negative payment, its paid total is 0.00 again. |
| Is integrity affected? | Yes: sums become wrong. |
| Correct alternative | Keep CHECK. The backend also checks the amount, but only for the website. |

### D11. Remove DEFAULT from the status

```sql
status            VARCHAR(10)   NOT NULL DEFAULT 'SCHEDULED',
```

| Question | Answer |
|---|---|
| What happens? | NOT NULL stays, so an INSERT must now give a status. |
| Does an error occur? | Yes, if it is missing: `null value in column "status"` |
| Does the result change? | The website still works, because the backend fills in `SCHEDULED`. The INSERT statements that leave out the status fail. |
| Is integrity affected? | Not affected. |
| Correct alternative | Keep DEFAULT, or write the status in every INSERT. |

### D12. Remove the double booking index

```sql
CREATE UNIQUE INDEX uq_appointments_doctor_slot
    ON appointments (doctor_id, scheduled_at)
    WHERE status <> 'CANCELLED';
```

| Question | Answer |
|---|---|
| What happens? | One doctor can have two active appointments at the same time. |
| Does an error occur? | No. |
| Does the result change? | Both INSERT statements succeed. |
| Is integrity affected? | Yes: the schedule contradicts itself. |
| Correct alternative | Keep the index. A SELECT before the INSERT can fail when two people book at the same moment. |

### D13. Remove only WHERE from that index

```sql
WHERE status <> 'CANCELLED'
```

| Question | Answer |
|---|---|
| What happens? | Cancelled appointments now block their time as well. |
| Does an error occur? | Yes, when the time is booked again: `duplicate key value violates unique constraint` |
| Does the result change? | A free time cannot be used after a cancellation. |
| Is integrity affected? | Safe, but too strict. |
| Correct alternative | Keep the condition. An index with WHERE is called a partial index. |

### D14. Remove a normal index

```sql
CREATE INDEX idx_appointments_patient   ON appointments (patient_id);
```

| Question | Answer |
|---|---|
| What happens? | PostgreSQL has to read the whole table to find the appointments of a patient. `EXPLAIN` shows `Seq Scan`. |
| Does an error occur? | No. |
| Does the result change? | The result is the same. With 35 rows you notice nothing, with millions of rows it becomes slow. |
| Is integrity affected? | Not affected. An index only changes the speed. |
| Correct alternative | Keep it for columns that are often used in WHERE or JOIN. |

### D15. Remove WHERE from UPDATE

```sql
UPDATE patients
SET phone = '555-0888'
WHERE full_name = 'Example Patient';
```

| Question | Answer |
|---|---|
| What happens? | Every patient gets the same phone number. |
| Does an error occur? | No. PostgreSQL answers `UPDATE 20`. |
| Does the result change? | All 20 rows changed instead of one. |
| Is integrity affected? | The constraints still hold, but the real phone numbers are lost. |
| Correct alternative | Use WHERE, best with the primary key. Try it inside BEGIN and check the number of rows before COMMIT. |

### D16. Remove WHERE from DELETE

```sql
DELETE FROM patients
WHERE full_name = 'Example Patient';
```

| Question | Answer |
|---|---|
| What happens? | PostgreSQL tries to delete all patients. |
| Does an error occur? | Here yes: `violates foreign key constraint "fk_invoices_patient"`. One billed patient stops the whole statement. |
| Does the result change? | Nothing is deleted. On a table without such protection it would work: `DELETE FROM payments` removed all 18 payments. |
| Is integrity affected? | The foreign key saved the data here. |
| Correct alternative | Always use WHERE. Run the same condition with SELECT first. |

### D17. Remove ON from a JOIN

```sql
JOIN patients    p   ON p.patient_id    = a.patient_id
```

| Question | Answer |
|---|---|
| What happens? | JOIN needs a condition. |
| Does an error occur? | Yes: `syntax error` |
| Does the result change? | With CROSS JOIN there is no error, but every appointment is combined with every patient: 10 scheduled appointments become 200 rows. |
| Is integrity affected? | The data does not change, but the result is wrong. |
| Correct alternative | Write ON with the foreign key and the primary key. |

### D18. Remove LEFT from LEFT JOIN

```sql
LEFT JOIN invoices i ON i.patient_id = p.patient_id
WHERE i.invoice_id IS NULL
```

| Question | Answer |
|---|---|
| What happens? | JOIN alone means INNER JOIN. Patients without an invoice are removed before WHERE looks for them. |
| Does an error occur? | No. |
| Does the result change? | 0 rows instead of 4 (Anna Kowalska, Chloe Martin, Grace Mwangi, Zainab Malik). |
| Is integrity affected? | Not affected. |
| Correct alternative | Keep LEFT JOIN to find rows without a partner. `NOT EXISTS` also works. |

### D19. Remove GROUP BY

```sql
GROUP BY status
```

| Question | Answer |
|---|---|
| What happens? | PostgreSQL does not know which status to show next to one total. |
| Does an error occur? | Yes: `column "appointments.status" must appear in the GROUP BY clause or be used in an aggregate function` |
| Does the result change? | No result. |
| Is integrity affected? | Not affected. |
| Correct alternative | Keep GROUP BY, or remove `status` from SELECT to count all rows. |

### D20. Remove ORDER BY

```sql
ORDER BY full_name;
```

| Question | Answer |
|---|---|
| What happens? | The same rows come back in an order that is not defined. |
| Does an error occur? | No. |
| Does the result change? | The order can look right today and change after an update. |
| Is integrity affected? | Not affected. |
| Correct alternative | Use ORDER BY whenever the order matters, and always together with LIMIT. |

### D21. Replace the subquery with a direct JOIN

```sql
LEFT JOIN (
    SELECT invoice_id, SUM(amount) AS total
    FROM payments
    GROUP BY invoice_id
) paid ON paid.invoice_id = i.invoice_id
```

| Question | Answer |
|---|---|
| What happens? | Joining `payments` directly gives one row for each payment. Invoices 5007 and 5012 have two payments, so they appear twice. |
| Does an error occur? | No. |
| Does the result change? | `SUM(i.amount)` becomes 2190 instead of 1890. |
| Is integrity affected? | Not affected, but the report is wrong. |
| Correct alternative | Add up the payments first and join afterwards, as in the project. |

### D22. Remove COALESCE

```sql
WHERE i.amount > COALESCE(paid.total, 0)
```

| Question | Answer |
|---|---|
| What happens? | An invoice without payments has the total NULL. A comparison with NULL is never true. |
| Does an error occur? | No. |
| Does the result change? | Only invoices 5016 and 5018 are found. The three completely unpaid ones (5011, 5017, 5019) disappear. |
| Is integrity affected? | Not affected, but the report hides debts. |
| Correct alternative | Keep `COALESCE(paid.total, 0)`, which turns NULL into 0. |

### D23. Change HAVING to WHERE

```sql
HAVING AVG(doc.consultation_fee) > 75
```

| Question | Answer |
|---|---|
| What happens? | WHERE works on single rows, before there are groups and averages. |
| Does an error occur? | Yes: `aggregate functions are not allowed in WHERE` |
| Does the result change? | No result. |
| Is integrity affected? | Not affected. |
| Correct alternative | HAVING for groups, WHERE for rows. |

### D24. Forget COMMIT

```sql
BEGIN;
UPDATE patients SET phone = '555-0888' WHERE patient_number = 1001;
COMMIT;
```

| Question | Answer |
|---|---|
| What happens? | The change never becomes final. When the connection closes, PostgreSQL undoes it. |
| Does an error occur? | No, and that makes it confusing. |
| Does the result change? | You see the new phone number in your own window, but nobody else does. Afterwards the old number is back. |
| Is integrity affected? | Not affected. Nothing half finished stays behind. |
| Correct alternative | Write COMMIT after all changes that belong together. A single statement without BEGIN is committed automatically. |

### D25. Remove $set

```js
db.medical_records.updateOne(
  { _id: ObjectId("650000000000000000000005") },
  { $set: { diagnosis: "Asthma" } }
)
```

| Question | Answer |
|---|---|
| What happens? | `updateOne` needs an update operator. |
| Does an error occur? | Yes: `Update document requires atomic operators` |
| Does the result change? | Nothing changes. |
| Is integrity affected? | Not affected. `replaceOne` would accept a document without `$set`, but it replaces all other fields. |
| Correct alternative | Keep `$set`. It changes the named fields and leaves the rest. |

### D26. Empty the filter of updateOne

```js
db.medical_records.updateOne(
  { },
  { $set: { diagnosis: "Asthma" } }
)
```

| Question | Answer |
|---|---|
| What happens? | With `{}` as filter, the first document that MongoDB finds is changed. |
| Does an error occur? | No. |
| Does the result change? | In the test, the record of Sara Ahmed was changed instead of the chosen one. |
| Is integrity affected? | Yes: a wrong patient has a wrong diagnosis. |
| Correct alternative | Always filter by `_id` to change one document. |

### D27. Empty the filter of deleteOne

```js
db.medical_records.deleteOne({ })
```

| Question | Answer |
|---|---|
| What happens? | With `{}` the first document found is deleted. |
| Does an error occur? | No. |
| Does the result change? | One record disappears, but probably the wrong one. |
| Is integrity affected? | Yes: medical data is lost. |
| Correct alternative | Filter by `_id`. The answer contains `deletedCount`, which shows whether something was deleted. |

### D28. Empty the filter of deleteMany

```js
db.medical_records.deleteMany({ })
```

| Question | Answer |
|---|---|
| What happens? | `deleteMany({})` removes every document of the collection. |
| Does an error occur? | No. |
| Does the result change? | All 21 medical records are deleted, not only those of one patient. |
| Is integrity affected? | Yes, severely. The patients in PostgreSQL stay, without any history. |
| Correct alternative | Keep the filter `{ patient_id: "..." }`. Run `countDocuments` with the same filter first. |

### D29. Remove the filter from find

```js
db.medical_records.find().sort({ visit_date: -1 })
```

| Question | Answer |
|---|---|
| What happens? | `find()` without a filter returns every document. |
| Does an error occur? | No. |
| Does the result change? | 21 records instead of the 2 of Sara Ahmed. |
| Is integrity affected? | The data is unchanged, but the profile would show the diagnoses of other patients. That is a privacy problem. |
| Correct alternative | Keep the filter `{ patient_id: "..." }`. |

### D30. Remove sort

```js
.sort({ visit_date: -1 })
```

| Question | Answer |
|---|---|
| What happens? | The order is no longer guaranteed. |
| Does an error occur? | No. |
| Does the result change? | In the test the order stayed the same, because MongoDB used the index `{ patient_id: 1, visit_date: -1 }`. You cannot rely on that. |
| Is integrity affected? | Not affected. |
| Correct alternative | Keep `sort`. -1 means newest first, 1 means oldest first. |

### D31. Write the UUID in capital letters

```js
db.medical_records.find({ patient_id: "A0000000-0000-4000-8000-000000000001" })
```

| Question | Answer |
|---|---|
| What happens? | MongoDB stores the UUID as text, and text is compared letter by letter. |
| Does an error occur? | No. |
| Does the result change? | 0 documents instead of 2. PostgreSQL would find the patient, because its type UUID ignores capital letters. |
| Is integrity affected? | Not affected. The validator accepts only small letters, so both forms can never be mixed. |
| Correct alternative | Always use small letters, as PostgreSQL shows them. |

### D32. Search _id with text instead of ObjectId

```js
db.medical_records.findOne({ _id: "650000000000000000000005" })
```

| Question | Answer |
|---|---|
| What happens? | Text is compared with an ObjectId. They are never equal. |
| Does an error occur? | No. |
| Does the result change? | The result is `null`, although the document exists. |
| Is integrity affected? | Not affected. |
| Correct alternative | Write `ObjectId("650000000000000000000005")`. |

### D33. Remove $unwind

```js
{ $unwind: "$medications" },
```

| Question | Answer |
|---|---|
| What happens? | The array is no longer split into single medicines. |
| Does an error occur? | No. |
| Does the result change? | MongoDB groups by whole lists such as `["Aspirin", "Atorvastatin"]`. 21 prescriptions contain 24 medicines, and combinations are counted instead of medicines. |
| Is integrity affected? | Not affected. |
| Correct alternative | Use `$unwind` before you group by a value inside an array. |

### D34. Remove the $ in "$diagnosis"

```js
{ $group: { _id: "$diagnosis", total: { $sum: 1 } } },
```

| Question | Answer |
|---|---|
| What happens? | Without `$` it is the fixed word "diagnosis", not the value of the field. |
| Does an error occur? | No. |
| Does the result change? | One group named `diagnosis` with the total 21. |
| Is integrity affected? | Not affected. |
| Correct alternative | Write `$` in front of a field name when you mean its value. |

### D35. Remove diagnosis from the validator

```js
required: ["patient_id", "doctor_id", "diagnosis", "symptoms", "visit_date"],
```

| Question | Answer |
|---|---|
| What happens? | MongoDB accepts a medical record without a diagnosis. |
| Does an error occur? | No. With the rule the error is `Document failed validation`. |
| Does the result change? | The record is saved, and its diagnosis is missing everywhere. |
| Is integrity affected? | Yes: incomplete documents are possible. |
| Correct alternative | Keep it as required. The backend checks the website, and the validator checks every other way in. |

### D36. Replace the whole embedded document

```js
{ $set: { "vitals.temperature": 37.2, doctor_notes: "Fever is falling" } }
```

| Question | Answer |
|---|---|
| What happens? | Without dot notation, `{ $set: { vitals: { heart_rate: 90 } } }` replaces the complete `vitals` object. |
| Does an error occur? | No. |
| Does the result change? | Temperature, blood pressure and weight are gone. With `"vitals.heart_rate": 90` they stay. |
| Is integrity affected? | Yes: measurements are lost. |
| Correct alternative | Use dot notation for one field inside an embedded document. |

### D37. Embed the patient instead of a reference

```js
patient_id: "a0000000-0000-4000-8000-000000000001",
```

| Question | Answer |
|---|---|
| What happens? | If each record contained a copy of the patient's name and phone, a change would have to be made in every document. If the id is simply left out, the validator refuses the record. |
| Does an error occur? | Without `patient_id`: `Document failed validation`. |
| Does the result change? | With copies, an old phone number can stay in old documents. |
| Is integrity affected? | Copies can contradict each other. |
| Correct alternative | Reference data that exists on its own and changes. Embed data that belongs to one document, such as vitals. |

### D38. Insert a document without checking the patient

```sql
SELECT * FROM patients WHERE patient_id = '...';
```

| Question | Answer |
|---|---|
| What happens? | The backend runs this SELECT before each insert into MongoDB. MongoDB itself does not know the patients, so it accepts any well-formed UUID. |
| Does an error occur? | No. In the test, a record for a patient who does not exist was saved. |
| Does the result change? | The record appears without a patient name. |
| Is integrity affected? | Yes: this is an orphaned document. |
| Correct alternative | Keep the check. It does the work of a foreign key between the databases. |

### D39. Delete in MongoDB before PostgreSQL

```sql
BEGIN;
DELETE FROM patients WHERE patient_id = '...';
-- now the four deleteMany commands in MongoDB
COMMIT;
```

| Question | Answer |
|---|---|
| What happens? | If the documents are deleted first, PostgreSQL can still refuse the patient afterwards. |
| Does an error occur? | Yes, because of the invoices, but too late. |
| Does the result change? | In the test, Sara Ahmed still existed in PostgreSQL but had 0 medical records instead of 2. |
| Is integrity affected? | Yes, severely: the databases disagree and data is lost. |
| Correct alternative | Run the SQL DELETE first, so that PostgreSQL can refuse before anything is lost. |

### D40. Remove the compensating delete

```js
db.medical_records.deleteOne({ _id: ObjectId("...") })
```

| Question | Answer |
|---|---|
| What happens? | The document is saved first, then the appointment is completed in PostgreSQL. If PostgreSQL fails, this command removes the document again. Without it, the document stays. |
| Does an error occur? | The user sees an error, although half of the work was saved. |
| Does the result change? | The medical record exists, but the appointment is still scheduled. If the user tries again, there are two records. |
| Is integrity affected? | Yes: the databases disagree. |
| Correct alternative | Keep it. An automated test forces this failure. |


## Section E: Rewrite exercises

Write the answers by hand. They are in the answer key at the end of this guide.


**E1.** Complete the query so that it lists only female patients, sorted by name.

```sql
SELECT full_name, phone
FROM patients
_____ gender = 'Female'
_____ full_name;
```

**E2.** This UPDATE should change only patient 1001. Correct it.

```sql
UPDATE patients
SET phone = '555-1234';
```

**E3.** Complete the JOIN that shows each appointment with the patient's name.

```sql
SELECT a.scheduled_at, p.full_name
FROM appointments a
JOIN patients p ON _____ = _____;
```

**E4.** Complete the query that counts the patients of each blood group.

```sql
SELECT blood_group, _____ AS total
FROM patients
_____ blood_group;
```

**E5.** Correct the error.

```sql
SELECT patient_id, SUM(amount)
FROM invoices
WHERE SUM(amount) > 100
GROUP BY patient_id;
```

**E6.** Write the missing constraint, so that each appointment belongs to an existing doctor.

```sql
CREATE TABLE appointments (
    appointment_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    doctor_id      UUID NOT NULL,
    _____
);
```

**E7.** Add a patient. The database should create the id.

```sql
INSERT INTO patients (_____)
VALUES ('Ali Khan', '1999-04-02', 'Male', '555-7000');
```

**E8.** This query should show departments without doctors too. Correct it.

```sql
SELECT d.name, COUNT(doc.doctor_id)
FROM departments d
JOIN staff s     ON s.department_id = d.department_id
JOIN doctors doc ON doc.staff_id = s.staff_id
GROUP BY d.name;
```

**E9.** Complete the query for the newest medical record of a patient.

```js
db.medical_records.find({ patient_id: "a0000000-0000-4000-8000-000000000001" })
  ._____({ visit_date: _____ })
  ._____(1)
```

**E10.** Correct the update. Only the status should change.

```js
db.prescriptions.updateOne(
  { },
  { status: "COMPLETED" }
)
```

**E11.** Find records with a heart rate above 100.

```js
db.medical_records.find({ _____: { _____: 100 } })
```

**E12.** Complete the pipeline that counts how often each medicine was prescribed.

```js
db.prescriptions.aggregate([
  { _____: "$medications" },
  { $group: { _id: _____, total: { $sum: _____ } } },
  { $sort: { total: _____ } }
])
```

**E13.** Add a finding without changing the other findings.

```js
db.medical_records.updateOne(
  { _id: ObjectId("650000000000000000000005") },
  { $set: { additional_findings: { swelling: true } } }
)
```

**E14.** Correct the query. It should return the prescriptions of Sara Ahmed.

```js
db.prescriptions.find({ _id: "a0000000-0000-4000-8000-000000000001" })
```

**E15.** Put the steps for deleting a patient in the right order.

```text
COMMIT;
db.medical_records.deleteMany({ patient_id: "..." })
BEGIN;
DELETE FROM patients WHERE patient_id = '...';
```


## Section F: The hybrid architecture

### F1. Why these two databases?

| Question | Answer |
|---|---|
| Why PostgreSQL? | Patients, appointments and money have clear relationships. Foreign keys, constraints and transactions protect them. |
| Why MongoDB? | A heart patient has an ECG and a fracture has an X-ray. Each document can have its own fields. |
| Why not only SQL? | It would work, but the varying findings would need many empty columns, extra tables or JSONB. |
| Why not only NoSQL? | MongoDB has no foreign keys. The rules for bookings and payments would have to be programmed. |
| What is the benefit of both? | Strict rules where they matter, and free structure where the data varies. |

### F2. How the integration works

1. PostgreSQL creates a UUID for each patient and doctor.
2. MongoDB documents store the same UUID as text.
3. The backend reads from both and combines the results.

There is no direct connection between the databases and no foreign key between them.

### F3. How references are kept correct

- **Before a write:** a SELECT in PostgreSQL checks that the patient and the doctor exist.
- **On delete:** the queries in C8 remove or block dependent data.
- **Limit:** someone who works directly in pgAdmin or Compass bypasses these checks.

### F4. Transactions

| | Inside PostgreSQL | Across both databases |
|---|---|---|
| Example | A new doctor in `staff` and `doctors` | A medical record and its appointment |
| All or nothing? | Yes, guaranteed | No |
| If something fails | ROLLBACK by the database | A compensating deleteOne, see C7 |
| Remaining risk | None | A crash at the wrong moment leaves a difference |

### F5. When one database is not available

This was tested by stopping each database while the application was running.

| Stopped | Still works | Does not work |
|---|---|---|
| MongoDB | Login, and the patient list for an administrator | Profile, medical records, prescriptions, laboratory reports, and the patient list for a doctor. The website says that MongoDB is not available. |
| PostgreSQL | Nothing that needs a login | Everything, because each request checks the user in PostgreSQL. The website says that PostgreSQL is not available. |

After the database starts again, the application continues without a restart.

### F6. Limitations

- Two systems must be installed, updated and backed up.
- There is no common transaction and no common foreign key.
- Reports over both databases must be joined by the backend.
- Two query languages must be learned.

## Section G: Viva questions

### Basic

**G1. What is your project about?**
A hospital management system with two databases. PostgreSQL stores structured data such as patients, appointments and payments. MongoDB stores flexible medical documents. The backend combines them.

**G2. How many tables and collections do you have?**
Seven tables: departments, staff, doctors, patients, appointments, invoices, payments. Four collections: medical_records, prescriptions, lab_reports, patient_activity.

**G3. What is a primary key?**
A column that identifies each row. It is unique and never NULL. Example: `patients.patient_id`.

**G4. What is a foreign key?**
A column that points to a key of another table. The database refuses a value that does not exist there. Example: `appointments.patient_id`.

**G5. What does CRUD mean?**
Create, Read, Update, Delete. In SQL: INSERT, SELECT, UPDATE, DELETE. In MongoDB: `insertOne`, `find` or `findOne`, `updateOne`, `deleteOne`.

**G6. What is the difference between DELETE and DROP?**
DELETE removes rows and keeps the table. DROP removes the table itself. `schema.sql` starts with DROP TABLE, so running it deletes all data.

**G7. What is NULL?**
A missing value. It is not 0 and not an empty text. You test it with `IS NULL`, not with `= NULL`.

**G8. What is the difference between COUNT(\*) and COUNT(email)?**
`COUNT(*)` counts rows. `COUNT(email)` counts only rows where email is not NULL. For the sample patients that is 20 and 16.

**G9. What is a document?**
A record of fields and values, similar to JSON. It can contain arrays and other documents.

**G10. What is a collection?**
A group of documents. It is comparable to a table, but its documents can have different fields.

**G11. What is an ObjectId?**
The identifier that MongoDB creates for `_id`. It has 12 bytes and contains the time of creation.

**G12. What is the difference between find and findOne?**
`find` returns a cursor with all matching documents. `findOne` returns one document, or `null` if there is no match.

**G13. How do you sort in both databases?**
SQL: `ORDER BY visit_date DESC`. MongoDB: `.sort({ visit_date: -1 })`.

**G14. What does CHECK do?**
It tests a condition for each new or changed row. Example: `CHECK (amount > 0)`.

### Intermediate

**G15. Which relationships do you have?**
One to many: a department has many staff. One to one: a staff member has at most one doctor row. Many to many: patients and doctors, connected through `appointments`.

**G16. What is normalization, and where did you use it?**
Storing each fact only once. A doctor's name is only in `staff`. The paid amount of an invoice is calculated from `payments` and not stored.

**G17. Why are staff and doctors two tables?**
All employees share a name, an email and a department. Only doctors have a licence and a fee. In one table these columns would be empty for nurses and receptionists.

**G18. What is the difference between WHERE and HAVING?**
WHERE filters rows before grouping. HAVING filters groups after it, so it can use COUNT, SUM and AVG.

**G19. What is the difference between INNER JOIN and LEFT JOIN?**
INNER JOIN returns only rows with a match on both sides. LEFT JOIN also keeps rows of the left table without a match.

**G20. In which order does SQL process a query?**
FROM and JOIN, WHERE, GROUP BY, HAVING, SELECT, ORDER BY, LIMIT. This explains why WHERE cannot use an aggregate function.

**G21. What do CASCADE, RESTRICT and SET NULL do?**
CASCADE deletes the dependent rows too. RESTRICT refuses the delete. SET NULL keeps the row and empties the reference. The project uses all three.

**G22. What is an index? What does it cost?**
A structure that finds rows quickly. It needs space, and each INSERT and UPDATE must change it as well.

**G23. Do foreign keys get an index automatically?**
Not in PostgreSQL. Only PRIMARY KEY and UNIQUE do. That is why `schema.sql` creates `idx_appointments_patient` and others.

**G24. Why NUMERIC and not FLOAT for money?**
FLOAT is not exact: 0.1 + 0.2 gives 0.30000000000000004. NUMERIC gives 0.3.

**G25. Why TIMESTAMPTZ?**
It stores an exact moment, independent of the timezone. Each browser shows it in local time.

**G26. Why UUID and not 1, 2, 3?**
The same id is used in two databases, and a UUID does not reveal how many patients there are. For people there is also `patient_number`.

**G27. When do you embed, and when do you reference?**
I embed data that belongs to one document and is read with it, like `vitals`. I reference data that exists on its own, like the patient.

**G28. What does `$set` do?**
It changes only the named fields. All other fields stay.

**G29. What does `$unset` do, and where do you use it?**
It removes a field. When a medical record is deleted, the field `medical_record_id` is removed from its prescriptions, so that they do not point to nothing.

**G30. What is an aggregation pipeline?**
Stages that process documents one after another. `$match` is like WHERE, `$group` like GROUP BY, `$sort` like ORDER BY.

**G31. Does MongoDB have rules in your project?**
Yes. Each collection has a `$jsonSchema` validator with required fields. Additional fields are allowed.

**G32. How do you prevent SQL injection?**
Values are never pasted into the SQL text. The SQL contains `$1`, `$2` and so on, and PostgreSQL receives the values separately.

**G33. How are passwords stored?**
As a bcrypt hash with a random salt. Equal passwords have different hashes, and the hash cannot be turned back into the password.

**G34. What is the difference between authentication and authorization?**
Authentication: who are you? Here: password and token. Authorization: what may you do? Here: the roles ADMIN and DOCTOR.

### Challenging

**G35. What is a transaction? Show one in your project.**
Several statements that succeed or fail together. Adding a doctor inserts into `staff` and `doctors` between BEGIN and COMMIT. If the licence number already exists, the staff row is undone too.

**G36. What does ACID mean?**
Atomicity: all or nothing. Consistency: the rules always hold. Isolation: parallel transactions do not disturb each other. Durability: committed data survives a crash.

**G37. Is saving a medical record and completing the appointment one transaction?**
No. A PostgreSQL transaction cannot include MongoDB. If PostgreSQL fails, the new document is deleted again. This is a compensating action.

**G38. What if the server crashes between the two writes?**
Then the databases can disagree, because the compensating code does not run either. Large systems use an outbox table or the saga pattern.

**G39. Two people book the same doctor at the same time. What happens?**
Both INSERT statements reach PostgreSQL. The unique index accepts one and refuses the other, and the second person sees "The doctor already has an appointment at this time". It compares only start times, so partly overlapping appointments are not detected.

**G40. Two payments arrive for the same invoice at the same time. What happens?**
`SELECT ... FOR UPDATE` locks the invoice. The second request waits, then sees the new balance. If its amount is too high, it is refused.

**G41. What is the N+1 problem, and how do you avoid it?**
One query for a list and then one more for each row. The ids of all patients in the list are collected, and one query reads their names: `WHERE patient_id = ANY(...)`.

**G42. Can MongoDB join collections? Why not use that for patients?**
`$lookup` joins collections of the same database. Patients are in PostgreSQL, so the backend combines them with the shared `patient_id`.

**G43. Can a document point to a patient who was deleted?**
Not through the website: deleting a patient also runs `deleteMany` in all four collections. Someone who deletes a patient directly in pgAdmin bypasses this, because PostgreSQL does not know MongoDB.

**G44. Why does a doctor get an error in the patient list when MongoDB is down, but an administrator does not?**
The patients of a doctor are found in both databases: from appointments in PostgreSQL and from medical records in MongoDB. An administrator sees all patients, so PostgreSQL is enough.

**G45. PostgreSQL has JSONB. Why MongoDB at all?**
PostgreSQL alone could do this. The project shows both models: MongoDB is made for documents, with its own aggregation and validation. The price is a second system and consistency that I must manage myself.

**G46. How do you know that your code works?**
Automated tests run against real PostgreSQL and MongoDB test databases. They cover CRUD, roles, invalid input, double booking, the combined profile and a forced PostgreSQL failure.

**G47. Why do you not use an ORM or mongoose models?**
They would write the queries for me. In this project the SQL and the MongoDB queries are written by hand, so each one can be read, changed and run in pgAdmin or in the MongoDB shell. Mongoose only opens the connection.


## Demonstration plan

About ten minutes. Run `npm run setup` in the `backend` folder again before the viva to get fresh sample data.

| Step | Show | Say |
|---|---|---|
| 1 | The diagram at the start of this guide | Seven tables, four collections and the shared UUID |
| 2 | pgAdmin: query 6 in `queries.sql` | A JOIN over five tables |
| 3 | pgAdmin: query 11 in `queries.sql` | SUM in a subquery finds unpaid invoices |
| 4 | Compass: two documents in `medical_records` | They have different findings |
| 5 | Website: the patient Michael Turner | One page from both databases |
| 6 | Website: book an appointment, then add a medical record for it | MongoDB gets the record, and PostgreSQL completes the appointment |
| 7 | Website: try to delete Sara Ahmed | The foreign key of `invoices` blocks it |
| 8 | Website: delete Zainab Malik | Removed from both databases |
| 9 | Website: Analytics, *Show query* | The real SQL and the real aggregation |
| 10 | Click a page, then copy its query from the backend window into pgAdmin | The website uses plain SQL |
| 11 | Log in as a doctor | Fewer pages, and only their own patients |

## Answer key for section E


**E1.** WHERE comes before ORDER BY.

```sql
SELECT full_name, phone
FROM patients
WHERE gender = 'Female'
ORDER BY full_name;
```

**E2.** Without WHERE, all patients change.

```sql
UPDATE patients
SET phone = '555-1234'
WHERE patient_number = 1001;
```

**E3.** Compare the primary key with the foreign key.

```sql
SELECT a.scheduled_at, p.full_name
FROM appointments a
JOIN patients p ON p.patient_id = a.patient_id;
```

**E4.** Every column in SELECT that is not inside an aggregate function must be in GROUP BY.

```sql
SELECT blood_group, COUNT(*) AS total
FROM patients
GROUP BY blood_group;
```

**E5.** WHERE cannot use SUM. HAVING can.

```sql
SELECT patient_id, SUM(amount)
FROM invoices
GROUP BY patient_id
HAVING SUM(amount) > 100;
```

**E6.** A foreign key needs the column here and the table and column that it points to.

```sql
CREATE TABLE appointments (
    appointment_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    doctor_id      UUID NOT NULL,
    FOREIGN KEY (doctor_id) REFERENCES doctors (doctor_id)
);
```

**E7.** Leave out `patient_id` and `patient_number`. The database fills them in.

```sql
INSERT INTO patients (full_name, date_of_birth, gender, phone)
VALUES ('Ali Khan', '1999-04-02', 'Male', '555-7000');
```

**E8.** Both joins must be LEFT JOIN. `COUNT(column)` does not count NULL, so Laboratory shows 0.

```sql
SELECT d.name, COUNT(doc.doctor_id)
FROM departments d
LEFT JOIN staff s     ON s.department_id = d.department_id
LEFT JOIN doctors doc ON doc.staff_id = s.staff_id
GROUP BY d.name;
```

**E9.** -1 sorts from new to old.

```js
db.medical_records.find({ patient_id: "a0000000-0000-4000-8000-000000000001" })
  .sort({ visit_date: -1 })
  .limit(1)
```

**E10.** It needs a filter for the right document and `$set`. Replace the three dots with a real id.

```js
db.prescriptions.updateOne(
  { _id: ObjectId("...") },
  { $set: { status: "COMPLETED" } }
)
```

**E11.** Dot notation needs quotation marks.

```js
db.medical_records.find({ "vitals.heart_rate": { $gt: 100 } })
```

**E12.** First one row for each medicine, then group, then sort.

```js
db.prescriptions.aggregate([
  { $unwind: "$medications" },
  { $group: { _id: "$medications.name", total: { $sum: 1 } } },
  { $sort: { total: -1 } }
])
```

**E13.** The first version replaces the whole embedded document.

```js
db.medical_records.updateOne(
  { _id: ObjectId("650000000000000000000005") },
  { $set: { "additional_findings.swelling": true } }
)
```

**E14.** `_id` identifies the prescription. `patient_id` is the reference to the patient.

```js
db.prescriptions.find({ patient_id: "a0000000-0000-4000-8000-000000000001" })
```

**E15.** PostgreSQL may refuse the DELETE. Only after it worked are the documents deleted, and COMMIT comes last.

```text
BEGIN;
DELETE FROM patients WHERE patient_id = '...';
db.medical_records.deleteMany({ patient_id: "..." })
COMMIT;
```
