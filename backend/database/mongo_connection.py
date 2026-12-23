"""MongoDB connection, managed by PyMongo."""

from pymongo import MongoClient

from config import MONGO_DB_NAME, MONGO_URI

# One client is shared by the whole application. It has its own connection
# pool and connects on first use. tz_aware returns dates with a UTC timezone.
client = MongoClient(MONGO_URI, serverSelectionTimeoutMS=5000, tz_aware=True)
mongo_db = client[MONGO_DB_NAME]

medical_records = mongo_db["medical_records"]
prescriptions = mongo_db["prescriptions"]
lab_reports = mongo_db["lab_reports"]
patient_activity = mongo_db["patient_activity"]
