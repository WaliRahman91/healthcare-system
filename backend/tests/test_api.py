from datetime import datetime, timedelta, timezone

import jwt
import pytest
from pymongo.errors import WriteError
from sqlalchemy.exc import OperationalError

import config
from database.mongo_connection import medical_records, patient_activity, prescriptions


def patient_id(number):
    return f"a0000000-0000-4000-8000-{number:012d}"


def doctor_id(number):
    return f"d0000000-0000-4000-8000-{number:012d}"


DOCTOR_1 = doctor_id(1)  # Dr. Amina Yusuf
SARA = patient_id(1)  # a patient of doctor 1
PETER = patient_id(14)  # not a patient of doctor 1


def at(days, hour=8):
    moment = datetime.now(timezone.utc) + timedelta(days=days)
    return moment.replace(hour=hour, minute=0, second=0, microsecond=0).isoformat()


def book(client, headers, patient, doctor=DOCTOR_1, when=None, **extra):
    return client.post("/api/appointments", headers=headers, json={
        "patient_id": patient, "doctor_id": doctor, "scheduled_at": when or at(100), "reason": "Test", **extra,
    })


# ------------------------------------------------------------- authentication
def test_login_rejects_wrong_password(client):
    response = client.post("/api/auth/login", json={"email": "amina.yusuf@hospital.example", "password": "wrong"})
    assert response.status_code == 401


def test_staff_without_login_cannot_log_in(client):
    response = client.post("/api/auth/login", json={"email": "omar.haddad@hospital.example", "password": ""})
    assert response.status_code == 401


def test_password_is_stored_as_hash(client):
    from database.sql_connection import SessionLocal
    from models import Staff
    with SessionLocal() as db:
        hashes = [staff.password_hash for staff in db.query(Staff) if staff.password_hash]
    assert len(hashes) == 9
    assert all(value.startswith("$2b$") for value in hashes)
    assert len(set(hashes)) == 9  # equal passwords, different salts


@pytest.mark.parametrize("path", [
    "patients", "doctors", "departments", "appointments", "medical-records", "prescriptions",
    "lab-reports", "patient-activity", "invoices", "analytics", "analytics/dashboard", "auth/me",
])
def test_endpoints_need_a_token(client, path):
    assert client.get(f"/api/{path}").status_code == 401


def test_expired_and_forged_tokens_are_rejected(client):
    past = datetime.now(timezone.utc) - timedelta(minutes=1)
    expired = jwt.encode({"sub": DOCTOR_1, "exp": past}, config.JWT_SECRET, "HS256")
    forged = jwt.encode({"sub": DOCTOR_1, "exp": past + timedelta(hours=1)}, "x" * 40, "HS256")
    for token in (expired, forged, "nonsense"):
        assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401


def test_deactivated_doctor_loses_access(client, admin, log_in_as):
    doctor = client.get(f"/api/doctors/{doctor_id(8)}", headers=admin).json()
    headers = log_in_as(doctor["email"])
    fields = ("full_name", "email", "phone", "department_id", "specialization", "license_number",
              "consultation_fee", "years_of_experience")
    body = {field: doctor[field] for field in fields}
    assert client.put(f"/api/doctors/{doctor_id(8)}", headers=admin, json={**body, "is_active": False}).status_code == 200
    assert client.get("/api/auth/me", headers=headers).status_code == 401
    assert client.put(f"/api/doctors/{doctor_id(8)}", headers=admin, json={**body, "is_active": True}).status_code == 200


# -------------------------------------------------------------- authorization
def test_doctor_cannot_manage(client, doctor):
    denied = [
        ("POST", "patients", {"full_name": "X", "date_of_birth": "2000-01-01", "gender": "Male", "phone": "12345"}),
        ("DELETE", f"patients/{SARA}", None),
        ("DELETE", f"doctors/{DOCTOR_1}", None),
        ("POST", "departments", {"name": "X", "location": "Y"}),
        ("GET", "invoices", None),
        ("GET", "analytics", None),
        ("POST", "lab-reports", {"patient_id": SARA, "doctor_id": DOCTOR_1, "test_name": "X"}),
    ]
    for method, path, body in denied:
        assert client.request(method, f"/api/{path}", headers=doctor, json=body).status_code == 403, path


def test_doctor_sees_only_own_patients(client, doctor):
    names = {row["full_name"] for row in client.get("/api/patients", headers=doctor).json()["items"]}
    assert "Sara Ahmed" in names and "Peter Novak" not in names
    assert client.get(f"/api/patients/{PETER}/full-profile", headers=doctor).status_code == 403
    for path in ("medical-records", "prescriptions", "lab-reports"):
        listed = client.get(f"/api/{path}?limit=500", headers=doctor).json()["items"]
        assert listed and {row["patient_name"] for row in listed} <= names


def test_doctor_cannot_act_for_another_doctor(client, doctor):
    assert book(client, doctor, SARA, doctor_id(2)).status_code == 403
    other = next(row for row in client.get("/api/prescriptions?limit=500", headers=doctor).json()["items"]
                 if row["doctor_id"] == DOCTOR_1)
    assert client.get(f"/api/prescriptions/{other['id']}", headers=doctor).status_code == 200
    foreign = prescriptions.find_one({"doctor_id": doctor_id(3)})
    assert client.get(f"/api/prescriptions/{foreign['_id']}", headers=doctor).status_code == 403
    assert client.delete(f"/api/prescriptions/{foreign['_id']}", headers=doctor).status_code == 403


# ----------------------------------------------------------- PostgreSQL CRUD
def test_patient_crud(client, admin, new_patient):
    url = f"/api/patients/{new_patient['patient_id']}"
    assert new_patient["patient_number"] > 1020
    fields = ("full_name", "date_of_birth", "gender")
    body = {**{field: new_patient[field] for field in fields}, "phone": "555-9001"}
    assert client.put(url, headers=admin, json=body).json()["phone"] == "555-9001"
    assert client.get(f"/api/patients?search={new_patient['patient_number']}", headers=admin).json()["total"] == 1
    assert client.delete(url, headers=admin).status_code == 204
    assert client.get(url, headers=admin).status_code == 404


def test_validation_messages_are_readable(client, admin):
    response = client.post("/api/patients", headers=admin, json={
        "full_name": " ", "date_of_birth": "2999-01-01", "gender": "Male", "phone": "12345"})
    assert response.status_code == 422
    assert "date of birth: Date of birth must be between 1900 and today" in response.json()["detail"]


def test_search_treats_wildcards_as_text(client, admin):
    assert client.get("/api/patients", params={"search": "%"}, headers=admin).json()["total"] == 0
    assert client.get("/api/medical-records", params={"search": ".*"}, headers=admin).json()["total"] == 0


def test_department_crud(client, admin):
    created = client.post("/api/departments", headers=admin, json={"name": "Neurology", "location": "Block D"})
    assert created.status_code == 201
    duplicate = client.post("/api/departments", headers=admin, json={"name": "Neurology", "location": "Block E"})
    assert duplicate.status_code == 409 and "already exists" in duplicate.json()["detail"]
    url = f"/api/departments/{created.json()['department_id']}"
    assert client.put(url, headers=admin, json={"name": "Neurology", "location": "Block F"}).json()["location"] == "Block F"
    assert client.delete(url, headers=admin).status_code == 204
    in_use = client.delete("/api/departments/b0000000-0000-4000-8000-000000000001", headers=admin)
    assert in_use.status_code == 409 and "staff members" in in_use.json()["detail"]


def test_doctor_crud_writes_two_tables(client, admin):
    body = {
        "full_name": "Dr. New Person", "email": "New.Person@hospital.example", "password": "a-long-password",
        "department_id": "b0000000-0000-4000-8000-000000000002", "specialization": "Electrophysiology",
        "license_number": "MED-9999", "consultation_fee": 99.5, "years_of_experience": 3,
    }
    created = client.post("/api/doctors", headers=admin, json=body)
    assert created.status_code == 201, created.text
    assert created.json()["department_name"] == "Cardiology"
    assert created.json()["email"] == "new.person@hospital.example"

    # A duplicate license must also undo the staff row (one transaction).
    clash = client.post("/api/doctors", headers=admin, json={**body, "email": "second@hospital.example"})
    assert clash.status_code == 409 and "license" in clash.json()["detail"]
    retry = client.post("/api/doctors", headers=admin,
                        json={**body, "email": "second@hospital.example", "license_number": "MED-9998"})
    assert retry.status_code == 201
    for response in (created, retry):
        assert client.delete(f"/api/doctors/{response.json()['doctor_id']}", headers=admin).status_code == 204
    assert client.delete(f"/api/doctors/{DOCTOR_1}", headers=admin).status_code == 409


def test_appointments_prevent_double_booking(client, admin):
    when = at(101)
    first = book(client, admin, SARA, when=when)
    assert first.status_code == 201
    clash = book(client, admin, PETER, when=when)
    assert clash.status_code == 409 and "already has an appointment" in clash.json()["detail"]

    url = f"/api/appointments/{first.json()['appointment_id']}"
    assert client.patch(f"{url}/status", headers=admin, json={"status": "CANCELLED"}).json()["status"] == "CANCELLED"
    second = book(client, admin, PETER, when=when)
    assert second.status_code == 201
    assert client.delete(url, headers=admin).status_code == 204
    assert client.delete(f"/api/appointments/{second.json()['appointment_id']}", headers=admin).status_code == 204


def test_appointment_filters(client, admin):
    listed = client.get("/api/appointments", headers=admin,
                        params={"status": "COMPLETED", "doctor_id": DOCTOR_1, "limit": 500}).json()
    assert listed["total"] == len(listed["items"]) > 0
    assert {(row["status"], row["doctor_id"]) for row in listed["items"]} == {("COMPLETED", DOCTOR_1)}
    future = client.get("/api/appointments", headers=admin, params={"date_from": at(1, 0), "limit": 500}).json()
    assert all(row["scheduled_at"] >= at(1, 0)[:19] for row in future["items"])


def test_invoice_and_payments(client, admin, new_patient):
    today = datetime.now(timezone.utc).date().isoformat()
    created = client.post("/api/invoices", headers=admin, json={
        "patient_id": new_patient["patient_id"], "description": "Test", "amount": 100.10,
        "issued_on": today, "due_on": today})
    assert created.status_code == 201, created.text
    url = f"/api/invoices/{created.json()['invoice_id']}"
    part = client.post(f"{url}/payments", headers=admin, json={"amount": 40, "method": "CARD"}).json()
    assert (part["payment_status"], part["balance"]) == ("PARTLY_PAID", 60.1)
    assert client.post(f"{url}/payments", headers=admin, json={"amount": 60.11}).status_code == 409
    assert client.post(f"{url}/payments", headers=admin, json={"amount": 60.10}).json()["payment_status"] == "PAID"
    assert client.delete(url, headers=admin).status_code == 409

    # Change the invoice, then remove the payments and the invoice itself.
    body = {"description": "Changed", "issued_on": today, "due_on": today}
    assert client.put(url, headers=admin, json={**body, "amount": 90}).status_code == 409
    raised = client.put(url, headers=admin, json={**body, "amount": 120}).json()
    assert (raised["description"], raised["balance"], raised["payment_status"]) == ("Changed", 19.9, "PARTLY_PAID")
    for payment in raised["payments"]:
        left = client.delete(f"{url}/payments/{payment['payment_id']}", headers=admin)
        assert left.status_code == 200, left.text
    assert left.json()["payment_status"] == "UNPAID"
    assert client.delete(f"{url}/payments/{payment['payment_id']}", headers=admin).status_code == 404
    assert client.delete(url, headers=admin).status_code == 204


# -------------------------------------------------------------- MongoDB CRUD
def test_medical_record_crud(client, admin):
    body = {
        "patient_id": SARA, "doctor_id": DOCTOR_1, "visit_date": at(0), "diagnosis": "Test diagnosis",
        "symptoms": ["Fever"], "vitals": {"temperature": 38, "blood_pressure": "120/80", "heart_rate": 85},
        "additional_findings": {"eye": {"left": "6/6"}},
    }
    created = client.post("/api/medical-records", headers=admin, json=body)
    assert created.status_code == 201, created.text
    url = f"/api/medical-records/{created.json()['id']}"
    stored = client.get(url, headers=admin).json()
    assert stored["vitals"]["heart_rate"] == 85 and stored["additional_findings"] == {"eye": {"left": "6/6"}}
    changes = {key: body[key] for key in ("visit_date", "symptoms")} | {"diagnosis": "Changed"}
    assert client.put(url, headers=admin, json=changes).json()["diagnosis"] == "Changed"
    assert client.get("/api/medical-records?search=changed", headers=admin).json()["total"] == 1
    assert client.delete(url, headers=admin).status_code == 204
    assert client.get(url, headers=admin).status_code == 404
    assert client.get("/api/medical-records/not-an-id", headers=admin).status_code == 404


def test_prescription_crud(client, doctor):
    created = client.post("/api/prescriptions", headers=doctor, json={
        "patient_id": SARA, "doctor_id": DOCTOR_1,
        "medications": [{"name": "Testamol", "dosage": "5 mg", "frequency": "Once a day"}]})
    assert created.status_code == 201, created.text
    url = f"/api/prescriptions/{created.json()['id']}"
    changed = client.put(url, headers=doctor, json={
        "medications": [{"name": "Testamol", "dosage": "10 mg", "frequency": "Once a day"}], "status": "COMPLETED"})
    assert (changed.json()["medications"][0]["dosage"], changed.json()["status"]) == ("10 mg", "COMPLETED")
    assert client.get("/api/prescriptions?search=testamol", headers=doctor).json()["total"] == 1
    assert client.delete(url, headers=doctor).status_code == 204


def test_lab_report_crud(client, admin):
    base = {"test_name": "Urine test", "category": "Biochemistry"}
    created = client.post("/api/lab-reports", headers=admin,
                          json={**base, "patient_id": SARA, "doctor_id": DOCTOR_1}).json()
    assert created["status"] == "PENDING" and created["reported_at"] is None
    url = f"/api/lab-reports/{created['id']}"
    assert client.put(url, headers=admin, json={**base, "status": "COMPLETED"}).status_code == 422
    results = [{"parameter": "Colour", "value": "Yellow"}, {"parameter": "pH", "value": 6.5}]
    done = client.put(url, headers=admin, json={**base, "status": "COMPLETED", "results": results}).json()
    assert done["reported_at"] and [row["value"] for row in done["results"]] == ["Yellow", 6.5]
    assert client.delete(url, headers=admin).status_code == 204


def test_patient_activity_crud(client, admin, doctor):
    created = client.post("/api/patient-activity", headers=doctor,
                          json={"patient_id": SARA, "description": "Prefers morning visits"})
    assert created.status_code == 201, created.text
    url = f"/api/patient-activity/{created.json()['id']}"
    assert client.put(url, headers=doctor, json={"description": "Prefers evenings"}).status_code == 200
    assert client.get(url, headers=doctor).json()["description"] == "Prefers evenings"
    listed = client.get("/api/patient-activity", headers=doctor, params={"patient_id": SARA}).json()
    assert listed["items"][0]["id"] == created.json()["id"]
    assert client.delete(url, headers=doctor).status_code == 204
    assert client.get(url, headers=doctor).status_code == 404

    system_entry = patient_activity.find_one({"patient_id": SARA, "activity_type": "PRESCRIPTION_CREATED"})
    system_url = f"/api/patient-activity/{system_entry['_id']}"
    assert client.delete(system_url, headers=admin).status_code == 409

    own = client.post("/api/patient-activity", headers=admin, json={"patient_id": SARA, "description": "By admin"})
    assert client.delete(f"/api/patient-activity/{own.json()['id']}", headers=doctor).status_code == 403
    assert client.post("/api/patient-activity", headers=doctor,
                       json={"patient_id": PETER, "description": "X"}).status_code == 403


def test_mongodb_validator_rejects_bad_documents(client):
    with pytest.raises(WriteError):
        medical_records.insert_one({"patient_id": SARA, "diagnosis": "No doctor"})


# --------------------------------------------------------- hybrid operations
def test_full_profile_combines_both_databases(client, admin, doctor):
    profile = client.get(f"/api/patients/{SARA}/full-profile", headers=admin).json()
    assert profile["patient"]["full_name"] == "Sara Ahmed"
    for section in ("appointments", "medical_records", "prescriptions", "lab_reports", "activity"):
        assert profile[section], section
    assert profile["billing"]["total_invoiced"] > 0
    assert client.get(f"/api/patients/{SARA}/full-profile", headers=doctor).json()["billing"] is None


def test_mongo_write_needs_existing_postgres_rows(client, admin):
    body = {"doctor_id": DOCTOR_1, "visit_date": at(0), "diagnosis": "X", "patient_id": patient_id(999)}
    assert client.post("/api/medical-records", headers=admin, json=body).status_code == 404


def test_medical_record_completes_appointment(client, doctor):
    appointment = book(client, doctor, SARA, when=at(102)).json()
    body = {"patient_id": SARA, "doctor_id": DOCTOR_1, "visit_date": at(0), "diagnosis": "Follow-up",
            "appointment_id": appointment["appointment_id"]}
    assert client.post("/api/medical-records", headers=doctor, json=body).status_code == 201
    url = f"/api/appointments/{appointment['appointment_id']}"
    assert client.get(url, headers=doctor).json()["status"] == "COMPLETED"


def test_failed_postgres_write_removes_mongo_document(client, admin, monkeypatch):
    from sqlalchemy.orm import Session
    appointment = book(client, admin, SARA, when=at(103)).json()

    def fail(self):
        raise OperationalError("COMMIT", {}, Exception("connection lost"))

    monkeypatch.setattr(Session, "commit", fail)
    response = client.post("/api/medical-records", headers=admin, json={
        "patient_id": SARA, "doctor_id": DOCTOR_1, "visit_date": at(0), "diagnosis": "Must be undone",
        "appointment_id": appointment["appointment_id"]})
    assert response.status_code == 503
    assert medical_records.count_documents({"diagnosis": "Must be undone"}) == 0


def test_deletes_leave_no_dangling_references(client, admin):
    appointment = book(client, admin, SARA, when=at(105)).json()
    record = client.post("/api/medical-records", headers=admin, json={
        "patient_id": SARA, "doctor_id": DOCTOR_1, "visit_date": at(0), "diagnosis": "Linked",
        "appointment_id": appointment["appointment_id"]}).json()
    prescription = client.post("/api/prescriptions", headers=admin, json={
        "patient_id": SARA, "doctor_id": DOCTOR_1, "medical_record_id": record["id"],
        "medications": [{"name": "Testamol", "dosage": "5 mg", "frequency": "Once a day"}]}).json()
    assert prescription["medical_record_id"] == record["id"]

    assert client.delete(f"/api/appointments/{appointment['appointment_id']}", headers=admin).status_code == 204
    assert client.get(f"/api/medical-records/{record['id']}", headers=admin).json()["appointment_id"] is None
    assert client.delete(f"/api/medical-records/{record['id']}", headers=admin).status_code == 204
    url = f"/api/prescriptions/{prescription['id']}"
    assert client.get(url, headers=admin).json()["medical_record_id"] is None
    assert client.delete(url, headers=admin).status_code == 204


def test_delete_patient_cleans_both_databases(client, admin, new_patient):
    new_id = new_patient["patient_id"]
    book(client, admin, new_id, when=at(104))
    client.post("/api/medical-records", headers=admin, json={
        "patient_id": new_id, "doctor_id": DOCTOR_1, "visit_date": at(0), "diagnosis": "X"})
    assert medical_records.count_documents({"patient_id": new_id}) == 1
    assert client.delete(f"/api/patients/{new_id}", headers=admin).status_code == 204
    assert medical_records.count_documents({"patient_id": new_id}) == 0
    assert patient_activity.count_documents({"patient_id": new_id}) == 0


def test_blocked_patient_delete_changes_nothing(client, admin):
    before = medical_records.count_documents({"patient_id": SARA})
    response = client.delete(f"/api/patients/{SARA}", headers=admin)
    assert response.status_code == 409 and "invoices" in response.json()["detail"]
    assert medical_records.count_documents({"patient_id": SARA}) == before > 0


def test_analytics_match_the_databases(client, admin, doctor):
    data = client.get("/api/analytics", headers=admin).json()
    total = client.get("/api/appointments?limit=1", headers=admin).json()["total"]
    assert sum(row["total"] for row in data["appointments_by_status"]["rows"]) == total
    patients = client.get("/api/patients?limit=1", headers=admin).json()["total"]
    for report in ("patients_by_age_group", "patients_by_gender"):
        assert sum(row["total"] for row in data[report]["rows"]) == patients
    assert sum(row["medical_records"] for row in data["doctor_workload"]["rows"]) == medical_records.count_documents({})
    assert client.get("/api/analytics/dashboard", headers=admin).json()["appointments"] == total
    assert client.get("/api/analytics/dashboard", headers=doctor).json()["revenue"] is None


def test_health(client):
    assert client.get("/api/health").json() == {"postgresql": "connected", "mongodb": "connected"}
