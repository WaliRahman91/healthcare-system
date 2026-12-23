"""PostgreSQL connection, managed by SQLAlchemy."""

from collections.abc import Iterator

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from config import DATABASE_URL

# The engine keeps a small pool of open connections and reuses them.
# pool_pre_ping replaces a connection that the server has closed.
engine = create_engine(DATABASE_URL, pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False)


class Base(DeclarativeBase):
    """Parent class of every SQLAlchemy model."""


def get_db() -> Iterator[Session]:
    """Give each request its own session and always close it afterwards."""
    with SessionLocal() as session:
        yield session
