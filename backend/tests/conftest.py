"""The tests use real databases named healthcare_test, never your own data.

Run from the backend folder:  python -m pytest
"""

import os
import secrets
import sys
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND))

from dotenv import load_dotenv  # noqa: E402
from sqlalchemy.engine import make_url  # noqa: E402

TEST_DATABASE = "healthcare_test"

# Point the application at the test databases before it is imported.
load_dotenv(BACKEND / ".env")
os.environ["DATABASE_URL"] = (
    make_url(os.environ["DATABASE_URL"]).set(database=TEST_DATABASE).render_as_string(hide_password=False)
)
os.environ["MONGO_DB_NAME"] = TEST_DATABASE

import setup_database  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import select  # noqa: E402

from database.sql_connection import SessionLocal  # noqa: E402
from main import app  # noqa: E402
from models import Staff  # noqa: E402
from utils.security import hash_password  # noqa: E402

ADMIN_EMAIL = "test.admin@hospital.example"
PASSWORD = secrets.token_urlsafe(12)


@pytest.fixture(scope="session")
def client():
    setup_database.check_requirements()
    setup_database.create_database_if_missing()
    setup_database.run_sql("schema.sql")
    setup_database.run_mongo("collections.js")
    setup_database.run_sql("sample_data.sql")
    setup_database.run_mongo("sample_data.js")
    with SessionLocal() as db:
        db.add(Staff(full_name="Test Admin", email=ADMIN_EMAIL, job_title="Administrator",
                     role="ADMIN", password_hash=hash_password(PASSWORD)))
        for doctor in db.scalars(select(Staff).where(Staff.role == "DOCTOR")):
            doctor.password_hash = hash_password(PASSWORD)
        db.commit()
    with TestClient(app) as test_client:
        yield test_client


def log_in(client, email):
    response = client.post("/api/auth/login", json={"email": email, "password": PASSWORD})
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


@pytest.fixture
def log_in_as(client):
    return lambda email: log_in(client, email)


@pytest.fixture(scope="session")
def admin(client):
    return log_in(client, ADMIN_EMAIL)


@pytest.fixture(scope="session")
def doctor(client):
    """Dr. Amina Yusuf, doctor 1 in the sample data."""
    return log_in(client, "amina.yusuf@hospital.example")


@pytest.fixture
def new_patient(client, admin):
    response = client.post("/api/patients", headers=admin, json={
        "full_name": "Test Patient", "date_of_birth": "1990-05-01", "gender": "Other", "phone": "555-9000",
    })
    assert response.status_code == 201, response.text
    return response.json()
