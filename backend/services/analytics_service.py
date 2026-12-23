"""Statistics from PostgreSQL, from MongoDB, and from both together.

The SQL is written out in full, and every report also returns the query that
produced it. The Analytics page can therefore show the real query next to its
result.
"""

import json

from sqlalchemy import text
from sqlalchemy.orm import Session

from database.mongo_connection import medical_records, prescriptions
from services.hybrid_service import visible_patient_ids
from utils.dependencies import CurrentUser

# ---------------------------------------------------------------------
# SQL
# ---------------------------------------------------------------------
PATIENTS_BY_AGE_GROUP = """
SELECT CASE
           WHEN date_part('year', age(date_of_birth)) < 18 THEN '0-17'
           WHEN date_part('year', age(date_of_birth)) < 40 THEN '18-39'
           WHEN date_part('year', age(date_of_birth)) < 60 THEN '40-59'
           ELSE '60+'
       END      AS label,
       COUNT(*) AS total
FROM patients
GROUP BY label
ORDER BY label
"""

PATIENTS_BY_GENDER = """
SELECT gender AS label, COUNT(*) AS total
FROM patients
GROUP BY gender
ORDER BY total DESC, gender
"""

APPOINTMENTS_BY_DEPARTMENT = """
SELECT d.name AS label, COUNT(a.appointment_id) AS total
FROM departments d
JOIN staff s          ON s.department_id = d.department_id
JOIN doctors doc      ON doc.staff_id = s.staff_id
LEFT JOIN appointments a ON a.doctor_id = doc.doctor_id
GROUP BY d.name
ORDER BY total DESC, d.name
"""

APPOINTMENTS_BY_STATUS = """
SELECT status AS label, COUNT(*) AS total
FROM appointments
GROUP BY status
ORDER BY total DESC, status
"""

REVENUE_BY_MONTH = """
SELECT to_char(month, 'YYYY-MM')   AS label,
       COALESCE(SUM(p.amount), 0)  AS total
FROM generate_series(
         date_trunc('month', CURRENT_DATE) - INTERVAL '5 months',
         date_trunc('month', CURRENT_DATE),
         INTERVAL '1 month'
     ) AS month
LEFT JOIN payments p ON date_trunc('month', p.paid_at) = month
GROUP BY month
ORDER BY month
"""

AVERAGE_FEE_BY_DEPARTMENT = """
SELECT d.name AS label, ROUND(AVG(doc.consultation_fee), 2) AS total
FROM departments d
JOIN staff s     ON s.department_id = d.department_id
JOIN doctors doc ON doc.staff_id = s.staff_id
GROUP BY d.name
ORDER BY total DESC
"""

DOCTOR_APPOINTMENTS = """
SELECT doc.doctor_id,
       s.full_name,
       doc.specialization,
       COUNT(a.appointment_id)                                       AS appointments,
       COUNT(a.appointment_id) FILTER (WHERE a.status = 'COMPLETED') AS completed
FROM doctors doc
JOIN staff s             ON s.staff_id = doc.staff_id
LEFT JOIN appointments a ON a.doctor_id = doc.doctor_id
GROUP BY doc.doctor_id, s.full_name, doc.specialization
ORDER BY appointments DESC, s.full_name
"""

PATIENT_AGES = """
SELECT patient_id, date_part('year', age(date_of_birth))::int AS age
FROM patients
"""

DASHBOARD_COUNTS = """
SELECT (SELECT COUNT(*) FROM patients)                                AS patients,
       (SELECT COUNT(*) FROM doctors)                                 AS doctors,
       (SELECT COUNT(*) FROM appointments)                            AS appointments,
       (SELECT COUNT(*) FROM appointments WHERE status = 'COMPLETED') AS completed_appointments
"""

DASHBOARD_REVENUE = """
SELECT (SELECT COALESCE(SUM(amount), 0) FROM payments) AS collected,
       (SELECT COALESCE(SUM(amount), 0) FROM payments
        WHERE paid_at >= date_trunc('month', now()))   AS collected_this_month,
       (SELECT COALESCE(SUM(amount), 0) FROM invoices) AS invoiced
"""

DOCTOR_COUNTS = """
SELECT COUNT(*)                                     AS appointments,
       COUNT(*) FILTER (WHERE status = 'COMPLETED') AS completed_appointments
FROM appointments
WHERE doctor_id = :doctor_id
"""

# ---------------------------------------------------------------------
# MongoDB aggregation pipelines
# ---------------------------------------------------------------------
TOP_DIAGNOSES = [
    {"$group": {"_id": "$diagnosis", "total": {"$sum": 1}}},
    {"$sort": {"total": -1, "_id": 1}},
    {"$limit": 8},
]

TOP_MEDICINES = [
    {"$unwind": "$medications"},
    {"$group": {"_id": "$medications.name", "total": {"$sum": 1}}},
    {"$sort": {"total": -1, "_id": 1}},
    {"$limit": 8},
]

COUNT_BY_DOCTOR = [{"$group": {"_id": "$doctor_id", "total": {"$sum": 1}}}]

DIAGNOSES_BY_PATIENT = [
    {"$group": {"_id": "$patient_id", "diagnoses": {"$addToSet": "$diagnosis"}}}
]


def sql_report(db: Session, title: str, query: str) -> dict:
    rows = [{"label": row.label, "total": float(row.total)} for row in db.execute(text(query))]
    return {"title": title, "source": "PostgreSQL", "query": query.strip(), "rows": rows}


def mongo_report(title: str, collection, pipeline: list[dict]) -> dict:
    rows = [{"label": row["_id"], "total": row["total"]} for row in collection.aggregate(pipeline)]
    return {
        "title": title,
        "source": "MongoDB",
        "query": show_pipeline(collection, pipeline),
        "rows": rows,
    }


def show_pipeline(collection, pipeline: list[dict]) -> str:
    stages = ",\n".join("  " + json.dumps(stage) for stage in pipeline)
    return f"db.{collection.name}.aggregate([\n{stages}\n])"


def get_doctor_workload(db: Session) -> dict:
    """Hybrid report: appointments from SQL, documents written from MongoDB."""
    records = {row["_id"]: row["total"] for row in medical_records.aggregate(COUNT_BY_DOCTOR)}
    issued = {row["_id"]: row["total"] for row in prescriptions.aggregate(COUNT_BY_DOCTOR)}
    rows = [
        {
            "doctor_id": str(row.doctor_id),
            "doctor_name": row.full_name,
            "specialization": row.specialization,
            "appointments": row.appointments,
            "completed": row.completed,
            "medical_records": records.get(str(row.doctor_id), 0),
            "prescriptions": issued.get(str(row.doctor_id), 0),
        }
        for row in db.execute(text(DOCTOR_APPOINTMENTS))
    ]
    return {
        "title": "Doctor workload",
        "source": "PostgreSQL + MongoDB",
        "query": "\n\n".join([
            "-- 1. PostgreSQL" + DOCTOR_APPOINTMENTS.rstrip(),
            "// 2. MongoDB\n" + show_pipeline(medical_records, COUNT_BY_DOCTOR),
            show_pipeline(prescriptions, COUNT_BY_DOCTOR),
            "# 3. Python matches the results on doctor_id",
        ]),
        "rows": rows,
    }


AGE_GROUPS = [("0-17", 0, 17), ("18-39", 18, 39), ("40-59", 40, 59), ("60+", 60, 200)]


def get_diagnoses_by_age(db: Session) -> dict:
    """Hybrid report: ages come from SQL and diagnoses come from MongoDB."""
    ages = {str(row.patient_id): row.age for row in db.execute(text(PATIENT_AGES))}
    counts: dict[str, dict[str, int]] = {}
    for row in medical_records.aggregate(DIAGNOSES_BY_PATIENT):
        age = ages.get(row["_id"])
        if age is None:
            continue
        group = next(name for name, low, high in AGE_GROUPS if low <= age <= high)
        for diagnosis in row["diagnoses"]:
            counts.setdefault(diagnosis, dict.fromkeys([name for name, _, _ in AGE_GROUPS], 0))[group] += 1
    rows = [
        {"diagnosis": diagnosis, "groups": groups, "total": sum(groups.values())}
        for diagnosis, groups in counts.items()
    ]
    rows.sort(key=lambda row: (-row["total"], row["diagnosis"]))
    return {
        "title": "Patients per diagnosis and age group",
        "source": "PostgreSQL + MongoDB",
        "query": "\n\n".join([
            "-- 1. PostgreSQL" + PATIENT_AGES.rstrip(),
            "// 2. MongoDB\n" + show_pipeline(medical_records, DIAGNOSES_BY_PATIENT),
            "# 3. Python matches the results on patient_id and counts each age group",
        ]),
        "rows": rows,
    }


def get_analytics(db: Session) -> dict:
    return {
        "patients_by_age_group": sql_report(db, "Patients by age group", PATIENTS_BY_AGE_GROUP),
        "patients_by_gender": sql_report(db, "Patients by gender", PATIENTS_BY_GENDER),
        "appointments_by_department": sql_report(db, "Appointments by department", APPOINTMENTS_BY_DEPARTMENT),
        "appointments_by_status": sql_report(db, "Appointments by status", APPOINTMENTS_BY_STATUS),
        "revenue_by_month": sql_report(db, "Payments received per month", REVENUE_BY_MONTH),
        "average_fee_by_department": sql_report(db, "Average consultation fee", AVERAGE_FEE_BY_DEPARTMENT),
        "top_diagnoses": mongo_report("Most common diagnoses", medical_records, TOP_DIAGNOSES),
        "top_medicines": mongo_report("Most prescribed medicines", prescriptions, TOP_MEDICINES),
        "doctor_workload": get_doctor_workload(db),
        "diagnoses_by_age": get_diagnoses_by_age(db),
    }


def get_dashboard_counts(db: Session, user: CurrentUser) -> dict:
    """Hospital totals for an administrator, own totals for a doctor."""
    if user.is_admin:
        counts = dict(db.execute(text(DASHBOARD_COUNTS)).mappings().one())
        revenue = db.execute(text(DASHBOARD_REVENUE)).mappings().one()
        return {
            **counts,
            "revenue": {
                "collected": float(revenue["collected"]),
                "collected_this_month": float(revenue["collected_this_month"]),
                "outstanding": float(revenue["invoiced"] - revenue["collected"]),
            },
        }
    counts = dict(db.execute(text(DOCTOR_COUNTS), {"doctor_id": user.doctor_id}).mappings().one())
    return {
        **counts,
        "patients": len(visible_patient_ids(db, user)),
        "doctors": None,
        "revenue": None,
    }
