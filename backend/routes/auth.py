from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select

from models import Staff
from schemas.auth_schema import LoginRequest, TokenResponse, UserResponse
from utils.dependencies import AnyUser, DbSession, may_log_in, to_current_user
from utils.security import create_access_token, verify_password

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


@router.post("/login", response_model=TokenResponse)
def login(data: LoginRequest, db: DbSession):
    """Check email and password, then return a signed token."""
    staff = db.scalar(select(Staff).where(Staff.email == data.email.strip().lower()))
    password_ok = verify_password(data.password, staff.password_hash if staff else None)
    if not password_ok or not may_log_in(staff):
        # The same answer for every cause, so it gives nothing away.
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Incorrect email or password")
    user = to_current_user(staff)
    return {
        "access_token": create_access_token(user.staff_id, user.role),
        "user": UserResponse(**vars(user)),
    }


@router.get("/me", response_model=UserResponse)
def get_me(user: AnyUser):
    """Return the logged-in user. The frontend calls this after a page reload."""
    return vars(user)
