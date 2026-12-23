-- =====================================================================
-- Smart Healthcare Data Management System : PostgreSQL schema
-- ---------------------------------------------------------------------
-- Seven tables hold the structured, relational half of the system.
-- Medical documents live in MongoDB (see database/nosql/collections.js).
--
-- WARNING: this script drops and recreates the seven tables.
-- Run it on an empty or demonstration database only.
-- =====================================================================

DROP TABLE IF EXISTS payments, invoices, appointments, doctors, staff, patients, departments;

-- ---------------------------------------------------------------------
-- 1. departments : the parent table for all hospital staff
-- ---------------------------------------------------------------------
CREATE TABLE departments (
    department_id  UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
    name           VARCHAR(100)  NOT NULL,
    location       VARCHAR(100)  NOT NULL,
    phone          VARCHAR(30),
    description    TEXT,
    created_at     TIMESTAMPTZ   NOT NULL DEFAULT now(),

    CONSTRAINT uq_departments_name UNIQUE (name)
);

-- ---------------------------------------------------------------------
-- 2. staff : every employee, including doctors and administrators
--    role          controls what a person may do in the application
--    password_hash is NULL for employees who have no login
-- ---------------------------------------------------------------------
CREATE TABLE staff (
    staff_id       UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
    department_id  UUID,
    full_name      VARCHAR(120)  NOT NULL,
    email          VARCHAR(255)  NOT NULL,
    phone          VARCHAR(30),
    job_title      VARCHAR(80)   NOT NULL,
    role           VARCHAR(10)   NOT NULL DEFAULT 'STAFF',
    password_hash  VARCHAR(100),
    is_active      BOOLEAN       NOT NULL DEFAULT TRUE,
    created_at     TIMESTAMPTZ   NOT NULL DEFAULT now(),

    CONSTRAINT uq_staff_email      UNIQUE (email),
    CONSTRAINT ck_staff_email_case CHECK (email = lower(email)),
    CONSTRAINT ck_staff_role       CHECK (role IN ('ADMIN', 'DOCTOR', 'STAFF')),
    CONSTRAINT fk_staff_department FOREIGN KEY (department_id)
        REFERENCES departments (department_id) ON DELETE RESTRICT
);

-- ---------------------------------------------------------------------
-- 3. doctors : details that only apply to doctors (one-to-one with staff)
--    Name, email and department are NOT repeated here. They already
--    live in staff, so storing them again would break normalization.
--    doctor_id is the identifier that MongoDB documents refer to.
-- ---------------------------------------------------------------------
CREATE TABLE doctors (
    doctor_id            UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
    staff_id             UUID           NOT NULL,
    specialization       VARCHAR(100)   NOT NULL,
    license_number       VARCHAR(50)    NOT NULL,
    consultation_fee     NUMERIC(10, 2) NOT NULL DEFAULT 0,
    years_of_experience  SMALLINT       NOT NULL DEFAULT 0,

    CONSTRAINT uq_doctors_staff      UNIQUE (staff_id),
    CONSTRAINT uq_doctors_license    UNIQUE (license_number),
    CONSTRAINT ck_doctors_fee        CHECK (consultation_fee >= 0),
    CONSTRAINT ck_doctors_experience CHECK (years_of_experience BETWEEN 0 AND 70),
    CONSTRAINT fk_doctors_staff      FOREIGN KEY (staff_id)
        REFERENCES staff (staff_id) ON DELETE CASCADE
);

-- ---------------------------------------------------------------------
-- 4. patients
--    patient_id     (UUID)   is shared with MongoDB
--    patient_number (1001..) is the short number people read and say
-- ---------------------------------------------------------------------
CREATE TABLE patients (
    patient_id               UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_number           INTEGER       GENERATED ALWAYS AS IDENTITY (START WITH 1001),
    full_name                VARCHAR(120)  NOT NULL,
    date_of_birth            DATE          NOT NULL,
    gender                   VARCHAR(10)   NOT NULL,
    blood_group              VARCHAR(3),
    phone                    VARCHAR(30)   NOT NULL,
    email                    VARCHAR(255),
    address                  TEXT,
    emergency_contact_name   VARCHAR(120),
    emergency_contact_phone  VARCHAR(30),
    created_at               TIMESTAMPTZ   NOT NULL DEFAULT now(),

    CONSTRAINT uq_patients_number UNIQUE (patient_number),
    CONSTRAINT uq_patients_email  UNIQUE (email),
    CONSTRAINT ck_patients_dob    CHECK (date_of_birth BETWEEN DATE '1900-01-01' AND CURRENT_DATE),
    CONSTRAINT ck_patients_gender CHECK (gender IN ('Female', 'Male', 'Other')),
    CONSTRAINT ck_patients_blood  CHECK (blood_group IN ('A+','A-','B+','B-','AB+','AB-','O+','O-'))
);

-- ---------------------------------------------------------------------
-- 5. appointments : resolves the many-to-many link of patients & doctors
--    Deleting a patient removes their appointments (CASCADE).
--    A doctor who has appointments cannot be deleted (RESTRICT).
-- ---------------------------------------------------------------------
CREATE TABLE appointments (
    appointment_id    UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id        UUID          NOT NULL,
    doctor_id         UUID          NOT NULL,
    scheduled_at      TIMESTAMPTZ   NOT NULL,
    duration_minutes  SMALLINT      NOT NULL DEFAULT 30,
    reason            VARCHAR(255)  NOT NULL,
    status            VARCHAR(10)   NOT NULL DEFAULT 'SCHEDULED',
    created_at        TIMESTAMPTZ   NOT NULL DEFAULT now(),

    CONSTRAINT ck_appointments_duration CHECK (duration_minutes BETWEEN 5 AND 240),
    CONSTRAINT ck_appointments_status   CHECK (status IN ('SCHEDULED', 'COMPLETED', 'CANCELLED', 'NO_SHOW')),
    CONSTRAINT fk_appointments_patient  FOREIGN KEY (patient_id)
        REFERENCES patients (patient_id) ON DELETE CASCADE,
    CONSTRAINT fk_appointments_doctor   FOREIGN KEY (doctor_id)
        REFERENCES doctors (doctor_id) ON DELETE RESTRICT
);

-- ---------------------------------------------------------------------
-- 6. invoices : a patient's bill, optionally for one appointment
--    There is no "status" or "amount paid" column. Both are calculated
--    from payments, so they can never disagree with the payment rows.
-- ---------------------------------------------------------------------
CREATE TABLE invoices (
    invoice_id      UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_number  INTEGER        GENERATED ALWAYS AS IDENTITY (START WITH 5001),
    patient_id      UUID           NOT NULL,
    appointment_id  UUID,
    description     VARCHAR(255)   NOT NULL,
    amount          NUMERIC(10, 2) NOT NULL,
    issued_on       DATE           NOT NULL DEFAULT CURRENT_DATE,
    due_on          DATE           NOT NULL DEFAULT CURRENT_DATE + 14,

    CONSTRAINT uq_invoices_number      UNIQUE (invoice_number),
    CONSTRAINT uq_invoices_appointment UNIQUE (appointment_id),
    CONSTRAINT ck_invoices_amount      CHECK (amount > 0),
    CONSTRAINT ck_invoices_due         CHECK (due_on >= issued_on),
    CONSTRAINT fk_invoices_patient     FOREIGN KEY (patient_id)
        REFERENCES patients (patient_id) ON DELETE RESTRICT,
    CONSTRAINT fk_invoices_appointment FOREIGN KEY (appointment_id)
        REFERENCES appointments (appointment_id) ON DELETE SET NULL
);

-- ---------------------------------------------------------------------
-- 7. payments : one invoice can be paid in several parts
-- ---------------------------------------------------------------------
CREATE TABLE payments (
    payment_id  UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_id  UUID           NOT NULL,
    amount      NUMERIC(10, 2) NOT NULL,
    method      VARCHAR(15)    NOT NULL DEFAULT 'CASH',
    paid_at     TIMESTAMPTZ    NOT NULL DEFAULT now(),

    CONSTRAINT ck_payments_amount  CHECK (amount > 0),
    CONSTRAINT ck_payments_method  CHECK (method IN ('CASH', 'CARD', 'BANK_TRANSFER', 'INSURANCE')),
    CONSTRAINT fk_payments_invoice FOREIGN KEY (invoice_id)
        REFERENCES invoices (invoice_id) ON DELETE CASCADE
);

-- ---------------------------------------------------------------------
-- Indexes
-- PostgreSQL indexes PRIMARY KEY and UNIQUE columns automatically, but
-- not foreign keys, so the ones we join and filter on are added here.
-- ---------------------------------------------------------------------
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
