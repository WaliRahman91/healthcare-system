"""Things that routes ask for with Depends(): the current user and role checks."""

from dataclasses import dataclass
from typing import Annotated
from uuid import UUID

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from database.sql_connection import get_db
from models import Staff
from utils.security import decode_access_token

DbSession = Annotated[Session, Depends(get_db)]
bearer_scheme = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class CurrentUser:
    staff_id: UUID
    full_name: str
    email: str
    role: str
    doctor_id: UUID | None

    @property
    def is_admin(self) -> bool:
        return self.role == "ADMIN"


def to_current_user(staff: Staff) -> CurrentUser:
    return CurrentUser(
        staff_id=staff.staff_id,
        full_name=staff.full_name,
        email=staff.email,
        role=staff.role,
        doctor_id=staff.doctor.doctor_id if staff.doctor else None,
    )


def may_log_in(staff: Staff | None) -> bool:
    if staff is None or not staff.is_active:
        return False
    return staff.role == "ADMIN" or (staff.role == "DOCTOR" and staff.doctor is not None)


def get_current_user(
    db: DbSession,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
) -> CurrentUser:
    """Step 1, authentication: who is calling?"""
    unauthorized = HTTPException(
        status.HTTP_401_UNAUTHORIZED,
        "Please log in again",
        headers={"WWW-Authenticate": "Bearer"},
    )
    if credentials is None:
        raise unauthorized
    try:
        staff_id = UUID(decode_access_token(credentials.credentials)["sub"])
    except (jwt.InvalidTokenError, ValueError):
        raise unauthorized from None

    # The role is read from the database and not trusted from the token, so a
    # deactivated account stops working at once.
    staff = db.get(Staff, staff_id)
    if not may_log_in(staff):
        raise unauthorized
    return to_current_user(staff)


AnyUser = Annotated[CurrentUser, Depends(get_current_user)]


def require_admin(user: AnyUser) -> CurrentUser:
    """Step 2, authorization: is this role allowed to do it?"""
    if not user.is_admin:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only an administrator can do this")
    return user


AdminUser = Annotated[CurrentUser, Depends(require_admin)]
