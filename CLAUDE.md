# Notes for Claude Code

University project that demonstrates a hybrid SQL and NoSQL database. The database is the main focus, so keep SQL, MongoDB and hybrid code easy to explain in a viva. All data is fictional.

## Commands (Windows paths)

- Setup: see `README.md`. The interactive step is `backend\.venv\Scripts\python setup_database.py`. It deletes existing data after a confirmation.
- Backend, from `backend`: `.venv\Scripts\python -m uvicorn main:app --reload`
- Frontend, from `frontend`: `npm.cmd run dev`
- Tests, from `backend`: `.venv\Scripts\python -m pytest`. They need both databases and `mongosh`, and use databases named `healthcare_test`.

## Rules of this codebase

- `database/sql/schema.sql` creates the tables. SQLAlchemy models only mirror it, so change both together.
- `patient_id` and `doctor_id` are UUIDs in PostgreSQL and lowercase UUID strings in MongoDB.
- Code that uses both databases belongs in `backend/services/hybrid_service.py`.
- Check patient and doctor with `ensure_patient` and `ensure_doctor` before any MongoDB write.
- An invoice's paid amount and status are calculated from payments and never stored.
- A new constraint needs a readable message in `CONSTRAINT_MESSAGES` in `backend/main.py`.
- Doctors only reach patients returned by `visible_patient_ids`. Check this in the backend, not only in the frontend.
- The sample data in `sample_data.sql` and `sample_data.js` shares fixed UUIDs. Change both together.
- `docs/DATABASE_VIVA_GUIDE.md` quotes real code. When database code changes, update the guide and create the PDF from it again.
- Passwords are never written in code, files or documentation.
- Avoid new libraries. Frontend colours are defined in `frontend/src/index.css`.
