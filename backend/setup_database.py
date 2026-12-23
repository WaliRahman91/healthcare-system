"""Prepares both databases and creates the first administrator.

    python setup_database.py              tables, collections, sample data, admin
    python setup_database.py --no-sample  the same without sample data
    python setup_database.py --password   only set a password for one account

Passwords are typed in and never shown. Only their bcrypt hash is stored.
"""

import argparse
import shutil
import subprocess
import sys
from getpass import getpass
from pathlib import Path

import psycopg
from psycopg import sql
from pymongo.errors import PyMongoError
from pymongo.uri_parser import parse_uri
from sqlalchemy import func, select
from sqlalchemy.engine import make_url

from config import DATABASE_URL, MONGO_DB_NAME, MONGO_URI
from database.mongo_connection import client
from database.sql_connection import SessionLocal
from models import Staff
from utils.security import check_password_rules, hash_password

SCRIPTS = Path(__file__).resolve().parent.parent / "database"


def ask_password(label: str) -> str:
    while True:
        password = getpass(f"{label}: ")
        try:
            check_password_rules(password)
        except ValueError as error:
            print(error)
            continue
        if getpass("Repeat it: ") == password:
            return password
        print("The two passwords are different. Try again.")


def connect_postgres(database: str | None = None) -> psycopg.Connection:
    url = make_url(DATABASE_URL)
    return psycopg.connect(
        host=url.host, port=url.port, user=url.username, password=url.password,
        dbname=database or url.database, autocommit=True,
    )


def create_database_if_missing() -> None:
    name = make_url(DATABASE_URL).database
    try:
        connection = connect_postgres("postgres")
    except psycopg.OperationalError as error:
        sys.exit(f"Could not connect to PostgreSQL. Check DATABASE_URL in .env.\n{error}")
    with connection:
        exists = connection.execute("SELECT 1 FROM pg_database WHERE datname = %s", [name]).fetchone()
        if not exists:
            connection.execute(sql.SQL("CREATE DATABASE {} ENCODING 'UTF8' TEMPLATE template0").format(sql.Identifier(name)))
            print(f"PostgreSQL: created database {name}")


def has_existing_data() -> bool:
    with connect_postgres() as connection:
        tables = connection.execute("SELECT to_regclass('public.patients')").fetchone()[0]
    return tables is not None or bool(client[MONGO_DB_NAME].list_collection_names())


def run_sql(filename: str) -> None:
    script = (SCRIPTS / "sql" / filename).read_text(encoding="utf-8")
    with connect_postgres() as connection, connection.transaction():
        connection.execute(script)
    print(f"PostgreSQL: ran {filename}")


def run_mongo(filename: str) -> None:
    """Run a .js script with mongosh, the MongoDB Shell."""
    # The scripts use "db", so the shell has to start in the right database.
    server, _, options = MONGO_URI.partition("?")
    uri = f"{server.rstrip('/')}/{MONGO_DB_NAME}" + (f"?{options}" if options else "")
    path = str(SCRIPTS / "nosql" / filename)
    subprocess.run([shutil.which("mongosh"), uri, "--quiet", "--file", path], check=True)
    print(f"MongoDB: ran {filename}")


def check_requirements() -> None:
    """Find problems before anything is changed."""
    if shutil.which("mongosh") is None:
        sys.exit("mongosh (MongoDB Shell) was not found. See step 1 of README.md.")
    if parse_uri(MONGO_URI).get("database"):
        sys.exit("Leave the database name out of MONGO_URI. It is set by MONGO_DB_NAME.")
    try:
        client.admin.command("ping")
    except PyMongoError:
        sys.exit("MongoDB did not answer. Is it running? (MONGO_URI in .env)")


def create_admin() -> None:
    print("\nCreate the administrator account")
    name = input("Full name: ").strip() or "Administrator"
    email = input("Email: ").strip().lower()
    while "@" not in email:
        email = input("Please type a valid email: ").strip().lower()
    password = ask_password("Password (at least 8 characters)")
    with SessionLocal() as db:
        db.add(Staff(
            full_name=name, email=email, job_title="System Administrator",
            role="ADMIN", password_hash=hash_password(password),
        ))
        db.commit()
    print(f"Administrator {email} created.")


def set_sample_doctor_passwords() -> None:
    print("\nThe sample doctors cannot log in until they have a password.")
    if input("Choose one password for all sample doctors? [Y/n] ").strip().lower() == "n":
        return
    password = ask_password("Password for the sample doctors")
    with SessionLocal() as db:
        doctors = db.scalars(select(Staff).where(Staff.role == "DOCTOR").order_by(Staff.email)).all()
        for doctor in doctors:
            doctor.password_hash = hash_password(password)
        example = doctors[0].email
        db.commit()
    print(f"Done. Example doctor login: {example}")


def set_password() -> None:
    email = input("Email of the account: ").strip().lower()
    with SessionLocal() as db:
        staff = db.scalar(select(Staff).where(func.lower(Staff.email) == email))
        if staff is None:
            sys.exit("No staff member has this email.")
        staff.password_hash = hash_password(ask_password("New password"))
        db.commit()
    print("Password changed.")


def main() -> None:
    parser = argparse.ArgumentParser(description="Set up the healthcare databases")
    parser.add_argument("--no-sample", action="store_true", help="do not load the sample data")
    parser.add_argument("--password", action="store_true", help="only set a password for one account")
    options = parser.parse_args()
    if options.password:
        set_password()
        return

    check_requirements()
    create_database_if_missing()
    if has_existing_data():
        print("Setup will DELETE everything in the current healthcare databases and start again.")
        if input('Type "delete" to continue: ').strip() != "delete":
            sys.exit("Nothing was changed.")

    run_sql("schema.sql")
    run_mongo("collections.js")
    if not options.no_sample:
        run_sql("sample_data.sql")
        run_mongo("sample_data.js")
    create_admin()
    if not options.no_sample:
        set_sample_doctor_passwords()
    print("\nSetup is complete.")


if __name__ == "__main__":
    main()
