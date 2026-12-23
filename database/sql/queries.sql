-- =====================================================================
-- SQL examples for learning and for the viva.
-- Run them one at a time in pgAdmin after loading the sample data.
-- =====================================================================

-- 1. SELECT + ORDER BY : list all patients alphabetically
SELECT patient_number, full_name, gender, phone
FROM patients
ORDER BY full_name;

-- 2. WHERE : female patients born after 1990
SELECT full_name, date_of_birth
FROM patients
WHERE gender = 'Female'
  AND date_of_birth > DATE '1990-12-31';

-- 3. INSERT : register a patient (id and number are created by the database)
INSERT INTO patients (full_name, date_of_birth, gender, blood_group, phone)
VALUES ('Example Patient', '1990-01-15', 'Male', 'O+', '555-0999')
RETURNING patient_id, patient_number;

-- 4. UPDATE : change one patient's phone number
UPDATE patients
SET phone = '555-0888'
WHERE full_name = 'Example Patient';

-- 5. DELETE : remove that patient again
DELETE FROM patients
WHERE full_name = 'Example Patient';

-- 6. INNER JOIN : upcoming appointments with patient, doctor and department
--    A doctor's name and department come from the staff table.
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

-- 7. LEFT JOIN : patients who have never been billed
--    LEFT JOIN keeps patients without a match, whose invoice_id is NULL.
SELECT p.patient_number, p.full_name
FROM patients p
LEFT JOIN invoices i ON i.patient_id = p.patient_id
WHERE i.invoice_id IS NULL
ORDER BY p.patient_number;

-- 8. COUNT + GROUP BY : how many appointments have each status
SELECT status, COUNT(*) AS total
FROM appointments
GROUP BY status
ORDER BY total DESC;

-- 9. SUM + GROUP BY : money received per month
SELECT to_char(paid_at, 'YYYY-MM') AS month,
       SUM(amount)                 AS received
FROM payments
GROUP BY to_char(paid_at, 'YYYY-MM')
ORDER BY month;

-- 10. AVG + HAVING : departments whose average consultation fee is over 75
--     WHERE filters rows before grouping, HAVING filters the groups.
SELECT d.name,
       COUNT(*)                            AS doctors,
       ROUND(AVG(doc.consultation_fee), 2) AS average_fee
FROM departments d
JOIN staff   s   ON s.department_id = d.department_id
JOIN doctors doc ON doc.staff_id    = s.staff_id
GROUP BY d.name
HAVING AVG(doc.consultation_fee) > 75
ORDER BY average_fee DESC;

-- 11. Subquery : what each unpaid invoice still owes
--     Payments are totalled first. Joining them directly would repeat an
--     invoice once per payment and count its amount more than once.
SELECT i.invoice_number,
       i.amount,
       COALESCE(paid.total, 0)            AS paid,
       i.amount - COALESCE(paid.total, 0) AS balance
FROM invoices i
LEFT JOIN (
    SELECT invoice_id, SUM(amount) AS total
    FROM payments
    GROUP BY invoice_id
) paid ON paid.invoice_id = i.invoice_id
WHERE i.amount > COALESCE(paid.total, 0)
ORDER BY balance DESC;

-- 12. Transaction : both statements succeed together or not at all.
--     ROLLBACK undoes them, so this example leaves the data unchanged.
BEGIN;
INSERT INTO staff (full_name, email, job_title, role)
VALUES ('Dr. Test Person', 'test.person@hospital.example', 'Doctor', 'DOCTOR');
INSERT INTO doctors (staff_id, specialization, license_number)
SELECT staff_id, 'Neurology', 'MED-TEST'
FROM staff
WHERE email = 'test.person@hospital.example';
ROLLBACK;

-- 13. Constraints at work. Each statement below should FAIL. Remove the
--     dashes to try one:
--   Breaks fk_invoices_patient (the patient has invoices):
--     DELETE FROM patients WHERE full_name = 'Sara Ahmed';
--   Breaks ck_payments_amount (a payment must be more than zero):
--     INSERT INTO payments (invoice_id, amount)
--     SELECT invoice_id, -5 FROM invoices LIMIT 1;
--   Breaks uq_departments_name (the name is already used):
--     INSERT INTO departments (name, location) VALUES ('Cardiology', 'Block Z');
