"""The timeline of a patient.

The backend writes most entries itself, for example "Appointment booked".
Users can add notes. Only notes can be changed or deleted, so nobody can
rewrite what the system has recorded.
"""

from datetime import datetime, timezone
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, status

from database.mongo_connection import patient_activity
from schemas.activity_schema import ActivityNoteCreate, ActivityNoteUpdate, ActivityResponse
from schemas.common import Page
from services import hybrid_service
from utils.dependencies import AnyUser, CurrentUser, DbSession

router = APIRouter(prefix="/api/patient-activity", tags=["Patient activity"])


def get_own_note(user: CurrentUser, activity_id: str) -> dict:
    document = hybrid_service.get_document(patient_activity, activity_id)
    if document["activity_type"] != "NOTE":
        raise HTTPException(status.HTTP_409_CONFLICT, "Entries written by the system cannot be changed")
    if not user.is_admin and document["actor"]["staff_id"] != str(user.staff_id):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You can only do this for your own notes")
    return document


@router.get("", response_model=Page[ActivityResponse])
def list_activity(
    db: DbSession,
    user: AnyUser,
    patient_id: UUID | None = None,
    search: str | None = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    return hybrid_service.find_documents(
        db, user, patient_activity,
        sort_field="created_at", search_fields=("description",),
        search=search, patient_id=patient_id, limit=limit, offset=offset,
    )


@router.post("", response_model=ActivityResponse, status_code=status.HTTP_201_CREATED)
def create_note(data: ActivityNoteCreate, db: DbSession, user: AnyUser):
    hybrid_service.ensure_patient(db, data.patient_id)
    hybrid_service.ensure_can_view_patient(db, user, data.patient_id)
    document = {
        "patient_id": str(data.patient_id),
        "activity_type": "NOTE",
        "description": data.description,
        "actor": {"staff_id": str(user.staff_id), "name": user.full_name, "role": user.role},
        "created_at": datetime.now(timezone.utc),
    }
    patient_activity.insert_one(document)
    return hybrid_service.add_names(db, [document])[0]


@router.get("/{activity_id}", response_model=ActivityResponse)
def get_activity(activity_id: str, db: DbSession, user: AnyUser):
    document = hybrid_service.get_document(patient_activity, activity_id)
    hybrid_service.ensure_can_view_patient(db, user, document["patient_id"])
    return hybrid_service.add_names(db, [document])[0]


@router.put("/{activity_id}", response_model=ActivityResponse)
def update_note(activity_id: str, data: ActivityNoteUpdate, db: DbSession, user: AnyUser):
    document = get_own_note(user, activity_id)
    changes = {"description": data.description, "updated_at": datetime.now(timezone.utc)}
    patient_activity.update_one({"_id": document["_id"]}, {"$set": changes})
    return hybrid_service.add_names(db, [{**document, **changes}])[0]


@router.delete("/{activity_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_note(activity_id: str, user: AnyUser):
    document = get_own_note(user, activity_id)
    patient_activity.delete_one({"_id": document["_id"]})
