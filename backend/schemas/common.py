"""Small building blocks shared by the other schemas."""

from decimal import Decimal
from typing import Annotated, Generic, TypeVar

from pydantic import AwareDatetime, BaseModel, ConfigDict, PlainSerializer, StringConstraints

Item = TypeVar("Item")


def text(max_length: int, min_length: int = 1):
    """A string that is trimmed, not empty and not too long."""
    return Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=min_length, max_length=max_length)
    ]


# Money is exact (Decimal) in Python and PostgreSQL, and a plain number in JSON.
Money = Annotated[Decimal, PlainSerializer(float, return_type=float, when_used="json")]

# Dates sent by the browser must say which timezone they are in.
Timestamp = AwareDatetime


class InputModel(BaseModel):
    """Request bodies. Unknown fields are refused, which catches typing mistakes."""

    model_config = ConfigDict(extra="forbid")


class OutputModel(BaseModel):
    """Responses. from_attributes lets Pydantic read SQLAlchemy objects."""

    model_config = ConfigDict(from_attributes=True)


class Page(BaseModel, Generic[Item]):
    """Every list endpoint answers in this shape."""

    items: list[Item]
    total: int
