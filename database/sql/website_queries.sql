-- =====================================================================
-- The SQL behind the website, page by page.
--
-- These are the queries that the backend sends to PostgreSQL, with real values
-- from the sample data in place of $1, $2, ... Open this file in the Query Tool
-- of pgAdmin 4, select one example and press F5.
--
-- Every change is between BEGIN and ROLLBACK, so your data stays the same.
-- Write COMMIT instead of ROLLBACK to keep a change.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Login
-- ---------------------------------------------------------------------

-- 1. Find the account with this email
--    The backend then compares the typed password with password_hash (bcrypt).
SELECT s.staff_id, s.full_name, s.email, s.role, s.is_active, s.password_hash, doc.doctor_id
FROM staff s
LEFT JOIN doctors doc ON doc.staff_id = s.staff_id
WHERE s.email = 'amina.yusuf@hospital.example';

-- ---------------------------------------------------------------------
-- Dashboard
-- ---------------------------------------------------------------------

-- 2. The numbers for the administrator
SELECT (SELECT COUNT(*) FROM patients)                                AS patients,
       (SELECT COUNT(*) FROM doctors)                                 AS doctors,
       (SELECT COUNT(*) FROM appointments)                            AS appointments,
       (SELECT COUNT(*) FROM appointments WHERE status = 'COMPLETED') AS completed_appointments;

SELECT (SELECT COALESCE(SUM(amount), 0) FROM payments) AS collected,
       (SELECT COALESCE(SUM(amount), 0) FROM payments
        WHERE paid_at >= date_trunc('month', now()))   AS collected_this_month,
       (SELECT COALESCE(SUM(amount), 0) FROM invoices)
         - (SELECT COALESCE(SUM(amount), 0) FROM payments) AS outstanding;

-- ---------------------------------------------------------------------
-- Patients
-- ---------------------------------------------------------------------

-- 3. Search patients, first page of 15
--    COUNT(*) OVER () is the number of all matching rows, not only of this page.
SELECT *, COUNT(*) OVER () AS total
FROM patients
WHERE (full_name ILIKE '%ahmed%' OR patient_number::text LIKE '%ahmed%' OR phone ILIKE '%ahmed%' OR email ILIKE '%ahmed%')
ORDER BY full_name, patient_number
LIMIT 15 OFFSET 0;

-- 4. Add a patient
--    PostgreSQL creates patient_id and patient_number. RETURNING shows them.
BEGIN;
INSERT INTO patients (full_name, date_of_birth, gender, blood_group, phone, email, address,
                      emergency_contact_name, emergency_contact_phone)
VALUES ('Ali Khan', '1999-04-02', 'Male', 'B+', '555-7000', NULL, NULL, NULL, NULL)
RETURNING *;
ROLLBACK;

-- 5. Change a patient
SELECT * FROM patients WHERE patient_id = 'a0000000-0000-4000-8000-000000000014';

BEGIN;
UPDATE patients
SET full_name = 'Peter Novak', date_of_birth = '1963-06-16', gender = 'Male', blood_group = 'AB-', phone = '555-7001', email = 'peter.novak@mail.example',
    address = '101 Station Street', emergency_contact_name = 'Eva Novak', emergency_contact_phone = '555-0414'
WHERE patient_id = 'a0000000-0000-4000-8000-000000000014'
RETURNING *;
ROLLBACK;

-- ---------------------------------------------------------------------
-- Full patient profile (both databases)
-- ---------------------------------------------------------------------

-- 6. Everything about Sara Ahmed
--    The same patient_id is used in PostgreSQL and in MongoDB.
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

SELECT payment_id, invoice_id, amount, method, paid_at
FROM payments
WHERE invoice_id = ANY('{f0000000-0000-4000-8000-000000000015,f0000000-0000-4000-8000-000000000001}'::uuid[])
ORDER BY paid_at;

SELECT COALESCE(SUM(i.amount), 0)                                  AS total_invoiced,
       COALESCE(SUM(paid.total), 0)                                AS total_paid,
       COALESCE(SUM(i.amount), 0) - COALESCE(SUM(paid.total), 0)   AS outstanding
FROM invoices i
LEFT JOIN (
    SELECT invoice_id, SUM(amount) AS total
    FROM payments
    GROUP BY invoice_id
) paid ON paid.invoice_id = i.invoice_id
WHERE i.patient_id = 'a0000000-0000-4000-8000-000000000001';

SELECT patient_id, full_name, patient_number
FROM patients
WHERE patient_id = ANY('{a0000000-0000-4000-8000-000000000001}'::uuid[]);

SELECT doc.doctor_id, s.full_name
FROM doctors doc
JOIN staff s ON s.staff_id = doc.staff_id
WHERE doc.doctor_id = ANY('{d0000000-0000-4000-8000-000000000001}'::uuid[]);

-- ---------------------------------------------------------------------
-- Doctors
-- ---------------------------------------------------------------------

-- 7. Search doctors
SELECT doc.doctor_id, doc.staff_id, s.full_name, s.email, s.phone,
       s.department_id, d.name AS department_name, s.is_active,
       doc.specialization, doc.license_number, doc.consultation_fee, doc.years_of_experience,
       COUNT(*) OVER () AS total
FROM doctors doc
JOIN staff s            ON s.staff_id = doc.staff_id
LEFT JOIN departments d ON d.department_id = s.department_id
WHERE (s.full_name ILIKE '%cardio%' OR doc.specialization ILIKE '%cardio%' OR doc.license_number ILIKE '%cardio%')
ORDER BY s.full_name
LIMIT 15 OFFSET 0;

-- 8. Add a doctor: two tables, one transaction
--    The backend passes the new staff_id from the first INSERT to the second.
--    Here a subquery finds it by email.
BEGIN;
INSERT INTO staff (full_name, email, phone, department_id, is_active, job_title, role, password_hash)
VALUES ('Dr. Nadia Rahimi', 'nadia.rahimi@hospital.example', NULL, 'b0000000-0000-4000-8000-000000000001', true, 'Doctor', 'DOCTOR', '(password hash)')
RETURNING staff_id;

INSERT INTO doctors (staff_id, specialization, license_number, consultation_fee, years_of_experience)
VALUES ((SELECT staff_id FROM staff WHERE email = 'nadia.rahimi@hospital.example'), 'Neurology', 'MED-7001', 90, 6)
RETURNING doctor_id;
ROLLBACK;

-- 9. Change a doctor
SELECT doc.doctor_id, doc.staff_id, s.full_name, s.email, s.phone,
       s.department_id, d.name AS department_name, s.is_active,
       doc.specialization, doc.license_number, doc.consultation_fee, doc.years_of_experience
FROM doctors doc
JOIN staff s            ON s.staff_id = doc.staff_id
LEFT JOIN departments d ON d.department_id = s.department_id
WHERE doc.doctor_id = 'd0000000-0000-4000-8000-000000000002';

SELECT * FROM departments WHERE department_id = 'b0000000-0000-4000-8000-000000000001';

BEGIN;
UPDATE staff
SET full_name = 'Dr. Daniel Osei', email = 'daniel.osei@hospital.example', phone = '555-0202', department_id = 'b0000000-0000-4000-8000-000000000001', is_active = true
WHERE staff_id = 'c0000000-0000-4000-8000-000000000002';

UPDATE doctors
SET specialization = 'Family Medicine', license_number = 'MED-2114', consultation_fee = 55, years_of_experience = 7
WHERE doctor_id = 'd0000000-0000-4000-8000-000000000002';
ROLLBACK;

SELECT doc.doctor_id, doc.staff_id, s.full_name, s.email, s.phone,
       s.department_id, d.name AS department_name, s.is_active,
       doc.specialization, doc.license_number, doc.consultation_fee, doc.years_of_experience
FROM doctors doc
JOIN staff s            ON s.staff_id = doc.staff_id
LEFT JOIN departments d ON d.department_id = s.department_id
WHERE doc.doctor_id = 'd0000000-0000-4000-8000-000000000002';

-- 10. Delete a doctor
--    The doctor of this example is already gone, so nothing is deleted here.
--    MongoDB is checked first. ON DELETE CASCADE then also removes the row in doctors.
BEGIN;
DELETE FROM staff WHERE staff_id = '0cd4e3b0-32bb-405f-8a18-e70ad7458552';
ROLLBACK;

-- ---------------------------------------------------------------------
-- Departments
-- ---------------------------------------------------------------------

-- 11. Departments with their number of staff and doctors
SELECT d.department_id, d.name, d.location, d.phone, d.description,
       COUNT(s.staff_id)    AS staff_count,
       COUNT(doc.doctor_id) AS doctor_count
FROM departments d
LEFT JOIN staff s     ON s.department_id = d.department_id
LEFT JOIN doctors doc ON doc.staff_id = s.staff_id
GROUP BY d.department_id
ORDER BY d.name;

-- 12. Add a department
BEGIN;
INSERT INTO departments (name, location, phone, description)
VALUES ('Neurology', 'Block D', NULL, NULL)
RETURNING *;
ROLLBACK;

-- 13. Change a department
BEGIN;
UPDATE departments
SET name = 'General Medicine', location = 'Block A, Ground floor', phone = NULL, description = NULL
WHERE department_id = 'b0000000-0000-4000-8000-000000000001'
RETURNING *;
ROLLBACK;

-- 14. Staff of a department
SELECT staff_id, full_name, job_title, email, phone, is_active
FROM staff
WHERE department_id = 'b0000000-0000-4000-8000-000000000001'
ORDER BY job_title, full_name;

-- 15. Delete a department
--    PostgreSQL refuses this if staff members belong to it.
--    The department of this example is already gone, so nothing is deleted here.
BEGIN;
DELETE FROM departments WHERE department_id = '329b566f-e798-4503-b5c4-48598bb8785f';
ROLLBACK;

-- ---------------------------------------------------------------------
-- Appointments
-- ---------------------------------------------------------------------

-- 16. Upcoming appointments, earliest first
--    Other filters of the page add more conditions with AND.
SELECT a.appointment_id, a.patient_id, a.doctor_id, a.scheduled_at,
       a.duration_minutes, a.reason, a.status,
       p.full_name AS patient_name, p.patient_number,
       s.full_name AS doctor_name, d.name AS department_name,
       COUNT(*) OVER () AS total
FROM appointments a
JOIN patients p         ON p.patient_id = a.patient_id
JOIN doctors doc        ON doc.doctor_id = a.doctor_id
JOIN staff s            ON s.staff_id = doc.staff_id
LEFT JOIN departments d ON d.department_id = s.department_id
WHERE a.status = 'SCHEDULED'
ORDER BY a.scheduled_at ASC, a.appointment_id
LIMIT 15 OFFSET 0;

-- 17. Book an appointment
--    The index uq_appointments_doctor_slot refuses a double booking.
BEGIN;
INSERT INTO appointments (patient_id, doctor_id, scheduled_at, duration_minutes, reason, status)
VALUES ('a0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', '2027-06-01T09:00:00.000Z', 30, 'Follow-up', 'SCHEDULED')
RETURNING appointment_id;
ROLLBACK;

-- 18. Change the status
SELECT a.appointment_id, a.patient_id, a.doctor_id, a.scheduled_at,
       a.duration_minutes, a.reason, a.status,
       p.full_name AS patient_name, p.patient_number,
       s.full_name AS doctor_name, d.name AS department_name
FROM appointments a
JOIN patients p         ON p.patient_id = a.patient_id
JOIN doctors doc        ON doc.doctor_id = a.doctor_id
JOIN staff s            ON s.staff_id = doc.staff_id
LEFT JOIN departments d ON d.department_id = s.department_id
WHERE a.appointment_id = 'e0000000-0000-4000-8000-000000000026';

BEGIN;
UPDATE appointments SET status = 'CANCELLED' WHERE appointment_id = 'e0000000-0000-4000-8000-000000000026';
ROLLBACK;

-- 19. Delete an appointment
BEGIN;
DELETE FROM appointments WHERE appointment_id = 'e0000000-0000-4000-8000-000000000027';
ROLLBACK;

-- ---------------------------------------------------------------------
-- Medical records
-- ---------------------------------------------------------------------

-- 20. Search medical records
--    Patients whose name, number, phone or email matches. Their ids go into the MongoDB filter.
SELECT patient_id
FROM patients
WHERE full_name ILIKE '%fever%'
   OR patient_number::text LIKE '%fever%'
   OR phone ILIKE '%fever%'
   OR email ILIKE '%fever%';

-- ---------------------------------------------------------------------
-- Billing
-- ---------------------------------------------------------------------

-- 21. Unpaid invoices
--    The paid amount and the status are calculated from the payments.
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
WHERE b.payment_status = 'UNPAID'
ORDER BY b.issued_on DESC, b.invoice_number DESC
LIMIT 15 OFFSET 0;

-- 22. Add an invoice
BEGIN;
INSERT INTO invoices (patient_id, appointment_id, description, amount, issued_on, due_on)
VALUES ('a0000000-0000-4000-8000-000000000001', NULL, 'X-ray', 70, '2026-12-24', '2027-01-07')
RETURNING invoice_id;
ROLLBACK;

-- 23. Change an invoice
--    FOR UPDATE locks the row until the transaction ends.
BEGIN;
SELECT * FROM invoices WHERE invoice_id = 'f0000000-0000-4000-8000-000000000019' FOR UPDATE;

SELECT COUNT(*)                                       AS payment_count,
       COALESCE(SUM(amount), 0)                       AS amount_paid,
       95::numeric - COALESCE(SUM(amount), 0)         AS balance
FROM payments
WHERE invoice_id = 'f0000000-0000-4000-8000-000000000019';

UPDATE invoices
SET description = 'Consultation and laboratory test', amount = 100, issued_on = '2026-12-22', due_on = '2027-01-05'
WHERE invoice_id = 'f0000000-0000-4000-8000-000000000019';
ROLLBACK;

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
WHERE b.invoice_id = 'f0000000-0000-4000-8000-000000000019'
ORDER BY b.issued_on DESC, b.invoice_number DESC
LIMIT 500 OFFSET 0;

-- 24. Add a payment
--    The invoice is locked and the open balance is checked before the INSERT.
BEGIN;
SELECT * FROM invoices WHERE invoice_id = 'f0000000-0000-4000-8000-000000000019' FOR UPDATE;

SELECT COUNT(*)                                       AS payment_count,
       COALESCE(SUM(amount), 0)                       AS amount_paid,
       100::numeric - COALESCE(SUM(amount), 0)         AS balance
FROM payments
WHERE invoice_id = 'f0000000-0000-4000-8000-000000000019';

INSERT INTO payments (invoice_id, amount, method) VALUES ('f0000000-0000-4000-8000-000000000019', 20, 'CARD');
ROLLBACK;

-- 25. Remove a payment
--    The website sends the id of the payment. Here a subquery finds one.
BEGIN;
DELETE FROM payments WHERE payment_id = (SELECT payment_id FROM payments WHERE invoice_id = 'f0000000-0000-4000-8000-000000000015' LIMIT 1)
  AND invoice_id = 'f0000000-0000-4000-8000-000000000015'
  RETURNING amount;
ROLLBACK;

-- 26. Delete an invoice without payments
BEGIN;
SELECT * FROM invoices WHERE invoice_id = 'f0000000-0000-4000-8000-000000000017' FOR UPDATE;

SELECT COUNT(*)                                       AS payment_count,
       COALESCE(SUM(amount), 0)                       AS amount_paid,
       145::numeric - COALESCE(SUM(amount), 0)         AS balance
FROM payments
WHERE invoice_id = 'f0000000-0000-4000-8000-000000000017';

DELETE FROM invoices WHERE invoice_id = 'f0000000-0000-4000-8000-000000000017';
ROLLBACK;

-- ---------------------------------------------------------------------
-- Analytics
-- ---------------------------------------------------------------------

-- 27. Patients by age group
SELECT CASE
           WHEN date_part('year', age(date_of_birth)) < 18 THEN '0-17'
           WHEN date_part('year', age(date_of_birth)) < 40 THEN '18-39'
           WHEN date_part('year', age(date_of_birth)) < 60 THEN '40-59'
           ELSE '60+'
       END      AS label,
       COUNT(*) AS total
FROM patients
GROUP BY label
ORDER BY label;

-- 28. Patients by gender
SELECT gender AS label, COUNT(*) AS total
FROM patients
GROUP BY gender
ORDER BY total DESC, gender;

-- 29. Appointments by department
SELECT d.name AS label, COUNT(a.appointment_id) AS total
FROM departments d
JOIN staff s          ON s.department_id = d.department_id
JOIN doctors doc      ON doc.staff_id = s.staff_id
LEFT JOIN appointments a ON a.doctor_id = doc.doctor_id
GROUP BY d.name
ORDER BY total DESC, d.name;

-- 30. Appointments by status
SELECT status AS label, COUNT(*) AS total
FROM appointments
GROUP BY status
ORDER BY total DESC, status;

-- 31. Payments received per month
SELECT to_char(month, 'YYYY-MM')   AS label,
       COALESCE(SUM(p.amount), 0)  AS total
FROM generate_series(
         date_trunc('month', CURRENT_DATE) - INTERVAL '5 months',
         date_trunc('month', CURRENT_DATE),
         INTERVAL '1 month'
     ) AS month
LEFT JOIN payments p ON date_trunc('month', p.paid_at) = month
GROUP BY month
ORDER BY month;

-- 32. Average consultation fee
SELECT d.name AS label, ROUND(AVG(doc.consultation_fee), 2) AS total
FROM departments d
JOIN staff s     ON s.department_id = d.department_id
JOIN doctors doc ON doc.staff_id = s.staff_id
GROUP BY d.name
ORDER BY total DESC;

-- 33. Doctor workload
SELECT doc.doctor_id,
       s.full_name AS doctor_name,
       doc.specialization,
       COUNT(a.appointment_id)                                       AS appointments,
       COUNT(a.appointment_id) FILTER (WHERE a.status = 'COMPLETED') AS completed
FROM doctors doc
JOIN staff s             ON s.staff_id = doc.staff_id
LEFT JOIN appointments a ON a.doctor_id = doc.doctor_id
GROUP BY doc.doctor_id, s.full_name, doc.specialization
ORDER BY appointments DESC, s.full_name;

-- 34. Patients per diagnosis and age group
SELECT patient_id, date_part('year', age(date_of_birth))::int AS age
FROM patients;

-- ---------------------------------------------------------------------
-- Delete a patient (both databases)
-- ---------------------------------------------------------------------

-- 35. Delete a patient who has no invoices
--    PostgreSQL deletes the appointments too (ON DELETE CASCADE). The documents in
--    MongoDB are deleted before the COMMIT.
--    The patient of this example is already gone, so nothing is deleted here.
BEGIN;
DELETE FROM patients WHERE patient_id = 'e00aa573-c3bd-41b7-8ae1-98456396ab9e';
ROLLBACK;

-- 36. Delete a patient who has invoices
--    This one FAILS on purpose: fk_invoices_patient protects the bills.
--    Remove the dashes to try it.
-- DELETE FROM patients WHERE patient_id = 'a0000000-0000-4000-8000-000000000001';

-- ---------------------------------------------------------------------
-- A doctor is logged in
-- ---------------------------------------------------------------------

-- 37. Which patients may Dr. Amina Yusuf see?
--    Patients with an appointment, plus patients from the medical records in MongoDB.
SELECT DISTINCT patient_id FROM appointments WHERE doctor_id = 'd0000000-0000-4000-8000-000000000001';

SELECT *, COUNT(*) OVER () AS total
FROM patients
WHERE patient_id = ANY('{a0000000-0000-4000-8000-000000000001,a0000000-0000-4000-8000-000000000006,a0000000-0000-4000-8000-000000000009,a0000000-0000-4000-8000-000000000016}'::uuid[])
ORDER BY full_name, patient_number
LIMIT 1 OFFSET 0;
