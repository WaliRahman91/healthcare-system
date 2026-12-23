"""Password hashing (bcrypt) and login tokens (JWT)."""

from datetime import datetime, timedelta, timezone
from uuid import UUID

import bcrypt
import jwt

from config import JWT_EXPIRE_MINUTES, JWT_SECRET

ALGORITHM = "HS256"


def check_password_rules(password: str) -> str:
    if len(password) < 8:
        raise ValueError("The password must have at least 8 characters")
    if len(password.encode()) > 72:
        raise ValueError("The password is too long (bcrypt accepts at most 72 bytes)")
    return password


def hash_password(password: str) -> str:
    """bcrypt adds a random salt, so equal passwords get different hashes."""
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


# Compared against when an account does not exist, so that the answer takes
# equally long and does not reveal which email addresses are registered.
_UNUSED_HASH = hash_password("no account has this password")


def verify_password(password: str, password_hash: str | None) -> bool:
    encoded = password.encode()
    if len(encoded) > 72:
        return False
    matches = bcrypt.checkpw(encoded, (password_hash or _UNUSED_HASH).encode())
    return matches and password_hash is not None


def create_access_token(staff_id: UUID, role: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(staff_id),
        "role": role,
        "iat": now,
        "exp": now + timedelta(minutes=JWT_EXPIRE_MINUTES),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=ALGORITHM)


def decode_access_token(token: str) -> dict:
    """Check signature and expiry. Raises jwt.InvalidTokenError if either is wrong."""
    return jwt.decode(token, JWT_SECRET, algorithms=[ALGORITHM], options={"require": ["sub", "exp"]})
