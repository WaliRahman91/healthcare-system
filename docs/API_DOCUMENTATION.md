# API documentation

The interactive version is at http://localhost:8000/docs while the backend is running.

## Basics

- Base address: `http://localhost:8000/api`
- Every endpoint except login and health needs the header `Authorization: Bearer <access_token>`.
- Lists answer with `{"items": [...], "total": 20}`. `total` counts all results, not only this page.
- Lists of patients, doctors, appointments, invoices and medical documents accept `limit` (1 to 500, default 50), `offset` and `search`.
- Errors answer with `{"detail": "A readable sentence"}`.
- Times need a timezone, for example `2026-05-01T09:00:00Z`.
- Create answers with 201, delete with 204 and no content.

In the tables, **Own** means that a doctor only reaches their own patients or their own work.

## Login

| Method | Path | Use | Access |
|---|---|---|---|
| POST | `/auth/login` | Get a token | Everyone |
| GET | `/auth/me` | The logged-in user | Admin, doctor |

```json
{ "email": "amina.yusuf@hospital.example", "password": "your password" }
```

## PostgreSQL endpoints

| Method | Path | Use | Admin | Doctor |
|---|---|---|---|---|
| GET | `/patients` | List and search | Yes | Own |
| POST | `/patients` | Create | Yes | No |
| GET | `/patients/{id}` | One patient | Yes | Own |
| PUT | `/patients/{id}` | Change | Yes | No |
| GET | `/doctors` | List. Filter: `department_id` | Yes | Yes |
| POST | `/doctors` | Create, in `staff` and `doctors` | Yes | No |
| GET | `/doctors/{id}` | One doctor | Yes | Yes |
| PUT | `/doctors/{id}` | Change, or deactivate with `is_active` | Yes | No |
| GET | `/departments` | List with number of staff | Yes | Yes |
| POST | `/departments` | Create | Yes | No |
| GET | `/departments/{id}/staff` | Staff of a department | Yes | No |
| PUT, DELETE | `/departments/{id}` | Change, delete | Yes | No |
| GET | `/appointments` | List. Filters: `status`, `doctor_id`, `patient_id`, `date_from`, `date_to`, `order` | Yes | Own |
| POST | `/appointments` | Book | Yes | Own |
| GET, PUT | `/appointments/{id}` | One, change | Yes | Own |
| PATCH | `/appointments/{id}/status` | Change only the status | Yes | Own |
| GET | `/invoices` | List. Filter: `payment_status` | Yes | No |
| POST | `/invoices` | Create | Yes | No |
| PUT | `/invoices/{id}` | Change | Yes | No |
| POST | `/invoices/{id}/payments` | Add a payment | Yes | No |
| DELETE | `/invoices/{id}/payments/{payment_id}` | Remove a payment | Yes | No |
| DELETE | `/invoices/{id}` | Delete, only without payments | Yes | No |

```json
POST /api/appointments
{
  "patient_id": "a0000000-0000-4000-8000-000000000001",
  "doctor_id": "d0000000-0000-4000-8000-000000000001",
  "scheduled_at": "2027-05-01T09:00:00Z",
  "duration_minutes": 30,
  "reason": "Follow-up"
}
```

## MongoDB endpoints

| Method | Path | Use | Admin | Doctor |
|---|---|---|---|---|
| GET | `/medical-records` | List. Filters: `patient_id`, `doctor_id` | Yes | Own patients |
| GET | `/medical-records/{id}` | One record | Yes | Own patients |
| PUT | `/medical-records/{id}` | Change | Yes | Own records |
| DELETE | `/medical-records/{id}` | Delete | Yes | No |
| GET | `/prescriptions` | List. Filters: `patient_id`, `status` | Yes | Own patients |
| GET | `/prescriptions/{id}` | One prescription | Yes | Own patients |
| POST | `/prescriptions` | Create | Yes | Own patients |
| PUT, DELETE | `/prescriptions/{id}` | Change, delete | Yes | Own prescriptions |
| GET | `/lab-reports` | List. Filters: `patient_id`, `status` | Yes | Own patients |
| GET | `/lab-reports/{id}` | One report | Yes | Own patients |
| POST | `/lab-reports` | Create | Yes | No |
| PUT, DELETE | `/lab-reports/{id}` | Change, delete | Yes | No |
| GET | `/patient-activity` | Timeline. Filter: `patient_id` | Yes | Own patients |
| POST | `/patient-activity` | Add a note | Yes | Own patients |
| GET | `/patient-activity/{id}` | One entry | Yes | Own patients |
| PUT, DELETE | `/patient-activity/{id}` | Change, delete. Only notes, not system entries. | Yes | Own notes |

These endpoints also use PostgreSQL to check access and to add the names of patients and doctors.

## Hybrid endpoints

| Method | Path | What it does in both databases |
|---|---|---|
| GET | `/patients/{id}/full-profile` | Combines the whole profile |
| POST | `/medical-records` | Adds the document and completes the appointment |
| DELETE | `/patients/{id}` | Deletes the patient everywhere (admin only) |
| DELETE | `/appointments/{id}` | Deletes the appointment and removes its id from medical records |
| DELETE | `/doctors/{id}` | Deletes only if neither database uses the doctor (admin only) |
| GET | `/analytics` | All reports, each with its query (admin only) |
| GET | `/analytics/dashboard` | Numbers for the dashboard |

```json
POST /api/medical-records
{
  "patient_id": "a0000000-0000-4000-8000-000000000001",
  "doctor_id": "d0000000-0000-4000-8000-000000000001",
  "appointment_id": null,
  "visit_date": "2026-12-01T09:00:00Z",
  "diagnosis": "Seasonal flu",
  "symptoms": ["Fever", "Cough"],
  "doctor_notes": "Patient advised to rest",
  "vitals": { "temperature": 38, "blood_pressure": "120/80", "heart_rate": 85 },
  "additional_findings": { "throat": "Slightly red" }
}
```

The answer of `full-profile`, shortened:

```json
{
  "patient": { "patient_number": 1001, "full_name": "Sara Ahmed" },
  "appointments": [],
  "billing": { "total_invoiced": 155.0, "total_paid": 155.0, "outstanding": 0.0, "invoices": [] },
  "medical_records": [],
  "prescriptions": [],
  "lab_reports": [],
  "activity": []
}
```

For a doctor, `billing` is `null`.

## Health

`GET /health` answers `{"postgresql": "connected", "mongodb": "connected"}`, or error 503 if a database is down.
