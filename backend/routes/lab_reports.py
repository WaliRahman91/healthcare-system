"""Administrators manage laboratory reports. Doctors can read them."""

from datetime import datetime, timezone
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query, status

from database.mongo_connection import lab_reports
from schemas.common import Page
from schemas.lab_report_schema import LabReportCreate, LabReportResponse, LabReportUpdate, LabStatus
from services import hybrid_service
from utils.dependencies import AdminUser, AnyUser, DbSession

router = APIRouter(prefix="/api/lab-reports", tags=["Laboratory reports"])


def to_document(data: LabReportUpdate, reported_at: datetime | None) -> dict:
    """reported_at is set when results are completed and kept on later edits."""
    if data.status == "PENDING":
        reported_at = None
    elif reported_at is None:
        reported_at = datetime.now(timezone.utc)
    return {
        "test_name": data.test_name,
        "category": data.category,
        "status": data.status,
        "results": [result.model_dump(exclude_none=True) for result in data.results],
        "remarks": data.remarks,
        "reported_at": reported_at,
    }


def log_completed(document: dict, user: AdminUser) -> None:
    hybrid_service.log_activity(
        document["patient_id"], user, "LAB_REPORT_COMPLETED",
        f"{document['test_name']} results available",
        abnormal_results=sum(result["flag"] != "NORMAL" for result in document["results"]),
    )


@router.get("", response_model=Page[LabReportResponse])
def list_lab_reports(
    db: DbSession,
    user: AnyUser,
    search: str | None = None,
    status_filter: Annotated[LabStatus | None, Query(alias="status")] = None,
    patient_id: UUID | None = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    return hybrid_service.find_documents(
        db, user, lab_reports,
        sort_field="ordered_at", search_fields=("test_name", "category"),
        search=search, patient_id=patient_id, status_filter=status_filter, limit=limit, offset=offset,
    )


@router.post("", response_model=LabReportResponse, status_code=status.HTTP_201_CREATED)
def create_lab_report(data: LabReportCreate, db: DbSession, user: AdminUser):
    hybrid_service.ensure_patient(db, data.patient_id)
    hybrid_service.ensure_doctor(db, data.doctor_id)
    document = {
        "patient_id": str(data.patient_id),
        "doctor_id": str(data.doctor_id),
        **to_document(data, None),
        "ordered_at": datetime.now(timezone.utc),
    }
    lab_reports.insert_one(document)
    if data.status == "COMPLETED":
        log_completed(document, user)
    else:
        hybrid_service.log_activity(data.patient_id, user, "LAB_TEST_ORDERED", f"{data.test_name} ordered")
    return hybrid_service.add_names(db, [document])[0]


@router.get("/{report_id}", response_model=LabReportResponse)
def get_lab_report(report_id: str, db: DbSession, user: AnyUser):
    document = hybrid_service.get_document(lab_reports, report_id)
    hybrid_service.ensure_can_view_patient(db, user, document["patient_id"])
    return hybrid_service.add_names(db, [document])[0]


@router.put("/{report_id}", response_model=LabReportResponse)
def update_lab_report(report_id: str, data: LabReportUpdate, db: DbSession, user: AdminUser):
    document = hybrid_service.get_document(lab_reports, report_id)
    changes = {**to_document(data, document.get("reported_at")), "updated_at": datetime.now(timezone.utc)}
    lab_reports.update_one({"_id": document["_id"]}, {"$set": changes})
    updated = {**document, **changes}
    if document["status"] == "PENDING" and data.status == "COMPLETED":
        log_completed(updated, user)
    return hybrid_service.add_names(db, [updated])[0]


@router.delete("/{report_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_lab_report(report_id: str, user: AdminUser):
    document = hybrid_service.get_document(lab_reports, report_id)
    lab_reports.delete_one({"_id": document["_id"]})
    hybrid_service.log_activity(
        document["patient_id"], user, "LAB_REPORT_DELETED", f"{document['test_name']} report deleted"
    )
