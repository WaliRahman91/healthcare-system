# Project architecture

## Overview

```text
Browser: React website (port 5173)
        |
        |  HTTP requests with JSON and a login token (JWT)
        v
Node.js backend with Express (port 8000)
        |                              |
        |  pg, plain SQL               |  mongoose, MongoDB commands
        v                              v
PostgreSQL (port 5432)          MongoDB (port 27017)
structured, related data        flexible medical documents
```

The browser never talks to a database directly. The backend is the only part that knows both databases, so it is also the place where they are joined.

## Why two databases

| | PostgreSQL | MongoDB |
|---|---|---|
| Stores | People, appointments, money | Medical documents |
| Shape of the data | The same columns for every row | Different fields for each document |
| Main strength here | Relationships, constraints, transactions, exact sums | Nested data and fields that vary by speciality |
| Example | An invoice must belong to a patient who exists | An ECG for a heart patient, an X-ray for a fracture |

## Folders

| Folder | Content |
|---|---|
| `database/sql` | `schema.sql`, `sample_data.sql`, example queries and the queries of the website |
| `database/nosql` | `collections.js`, `sample_data.js`, example queries and the commands of the website |
| `backend/database` | One connection file for each database, and `query_log.js`, which prints the queries |
| `backend/routes` | API endpoints with their SQL or MongoDB queries, one file for each subject |
| `backend/services` | `hybrid_service.js` joins both databases. `billing_service.js` reads invoices with their balance. `analytics_service.js` makes the reports. |
| `backend/utils` | Input checks, password hashing, tokens, role checks and error messages |
| `backend/tests` | Automated tests against real test databases |
| `frontend/src/pages` | One file for each page |
| `frontend/src/components` | Parts used by several pages, and the forms |
| `frontend/src/services/api.js` | All communication with the backend |

### Files added to the original plan

| File | Reason |
|---|---|
| `backend/config.js` | Reads all settings from `.env` in one place |
| `backend/setup_database.js` | Creates both databases and the first administrator without a password in the code |
| `backend/routes/billing.js`, `pages/Billing.jsx` | `invoices` and `payments` need a way to be used |
| `backend/routes/patient_activity.js` | CRUD for the timeline: users can add, change and delete notes |
| `pages/Departments.jsx` | An administrator must be able to manage departments |
| `pages/PatientProfile.jsx` | Shows the full hybrid profile |
| `queries.sql`, `queries.js` | Examples for learning and for the viva |
| `website_queries.sql`, `website_queries.js` | Every query of the website with example values, to run in pgAdmin and mongosh |

## What happens in one request

Example: a doctor opens a patient.

1. React sends `GET /api/patients/{id}/full-profile` with the token.
2. `requireUser` checks the token and loads the user from PostgreSQL.
3. The route calls `getFullProfile` in `hybrid_service.js`.
4. The service checks that this doctor may see this patient.
5. It reads personal details and appointments from PostgreSQL.
6. It reads records, prescriptions, laboratory reports and activity from MongoDB, using the same `patient_id`.
7. It returns one JSON answer, and React shows it.

## Login and roles

**Authentication** answers "who are you?"

1. The user sends an email and a password to `POST /api/auth/login`.
2. The backend finds the staff row and compares the password with its **bcrypt hash**. The real password is not stored anywhere.
3. If it matches, the backend creates a **JWT**. This is a small signed text with the staff id, the role and an expiry time.
4. The browser keeps the token in `sessionStorage` and sends it with every request in the header `Authorization: Bearer ...`.
5. For every request the backend checks the signature and the expiry time. A changed token no longer fits its signature and is refused.

**Authorization** answers "may you do this?"

| Rule | Where it is checked |
|---|---|
| Only an administrator may use an endpoint | `requireAdmin` in `utils/auth.js`, otherwise error 403 |
| A doctor sees only patients under their care | `visiblePatientIds` in `hybrid_service.js` |
| A doctor changes only their own appointments, records and prescriptions | `ensureOwnDoctorId` in `hybrid_service.js` |
| Pages and buttons that a role cannot use are hidden | `ProtectedRoute.jsx` and `Sidebar.jsx` |

The last rule is only for convenience. Someone can change code in their own browser, so the backend checks every request itself.

| Action | Administrator | Doctor |
|---|---|---|
| Dashboard | Whole hospital, with revenue | Own numbers |
| Patients | Manage all | View own patients |
| Doctors, departments, billing, analytics | Manage | No access to the pages |
| Appointments | Manage all | Manage own |
| Medical records | Manage all | View for own patients, create, correct own |
| Prescriptions | Manage all | View for own patients, manage own |
| Laboratory reports | Manage all | View for own patients |
| Patient activity | View all, manage notes | View for own patients, manage own notes |

**Logout** deletes the token in the browser. The token itself would stay valid until it expires. If an account must stop at once, an administrator deactivates the doctor: the backend reads the account from the database for every request.

**The first administrator** is created by `setup_database.js`. It asks for the password in the terminal and stores only the hash.

## Errors

Every error has the form `{"detail": "A readable sentence"}`.

| Code | Meaning |
|---|---|
| 401 | Not logged in, or the token has expired |
| 403 | Logged in, but not allowed |
| 404 | Not found |
| 409 | Conflicts with existing data, for example a double booking |
| 422 | The input is not valid |
| 503 | A database does not answer |

## Known limits

This is a demonstration system and not ready for real patients. For example, it has no encrypted connection (HTTPS), no limit on login attempts, no password reset and no backup plan. PostgreSQL and MongoDB also do not share one transaction. `DATABASE_EXPLANATION.md` explains how the backend deals with that.
