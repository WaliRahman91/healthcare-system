from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    email: str = Field(max_length=255)
    password: str = Field(max_length=200)


class UserResponse(BaseModel):
    staff_id: UUID
    doctor_id: UUID | None
    full_name: str
    email: str
    role: Literal["ADMIN", "DOCTOR"]


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse
