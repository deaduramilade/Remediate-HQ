"""SQLAlchemy 2.0 database engine, DATABASE_URL validation, and request session helpers."""

from collections.abc import Generator
from urllib.parse import urlparse

from sqlalchemy import create_engine
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import get_settings


class Base(DeclarativeBase):
    """Declarative base for all RemediateHQ ORM models."""


POSTGRES_URL_SCHEMES: tuple[str, ...] = (
    "postgresql://",
    "postgresql+psycopg://",
    "postgresql+psycopg2://",
)

_PLACEHOLDER_MARKERS: tuple[str, ...] = (
    "placeholder",
    "changeme",
    "replace_with",
    "<",
    ">",
)

_engine: Engine | None = None
_session_factory: sessionmaker[Session] | None = None


def is_placeholder_database_url(database_url: str | None) -> bool:
    """Return True when DATABASE_URL is missing, blank, or uses non-secret template placeholders."""
    if not database_url or not database_url.strip():
        return True
    lowered = database_url.strip().lower()
    return any(marker in lowered for marker in _PLACEHOLDER_MARKERS)


def validate_database_url(
    database_url: str | None,
    *,
    allow_sqlite_test: bool = False,
) -> str:
    """Validate DATABASE_URL and raise a clear RuntimeError if missing, placeholder, or malformed."""
    if not database_url or not database_url.strip():
        raise RuntimeError(
            "DATABASE_URL is not configured. Set a live PostgreSQL DSN in your environment or .env file."
        )

    cleaned = database_url.strip()
    if is_placeholder_database_url(cleaned):
        raise RuntimeError(
            "DATABASE_URL uses template placeholder values. Configure real PostgreSQL credentials in .env."
        )

    if cleaned.lower().startswith("postgres://"):
        cleaned = "postgresql://" + cleaned[len("postgres://") :]

    lowered = cleaned.lower()
    if lowered.startswith("sqlite:///") or lowered == "sqlite:///:memory:":
        if not allow_sqlite_test:
            raise RuntimeError(
                "SQLite DATABASE_URL is permitted only in test/validation contexts; configure PostgreSQL for live mode."
            )
        return cleaned

    if not lowered.startswith(POSTGRES_URL_SCHEMES):
        raise RuntimeError(
            "Invalid DATABASE_URL scheme. Expected postgresql://, postgresql+psycopg://, or postgresql+psycopg2://."
        )

    parsed = urlparse(cleaned)
    if not parsed.hostname or not parsed.path or parsed.path == "/":
        raise RuntimeError(
            "Invalid PostgreSQL DATABASE_URL: hostname and database name are required."
        )
    return cleaned


def has_configured_database_url() -> bool:
    """Return True when ENVIRONMENT points to a usable validated SQLAlchemy database URL."""
    settings = get_settings()
    if is_placeholder_database_url(settings.DATABASE_URL):
        return False
    try:
        validate_database_url(
            settings.DATABASE_URL,
            allow_sqlite_test=(settings.ENVIRONMENT.lower() in ("test", "testing")),
        )
        return True
    except RuntimeError:
        return False


def reset_engine() -> None:
    """Dispose cached SQLAlchemy engine and session factory (safe for env reloads/tests)."""
    global _engine, _session_factory
    if _engine is not None:
        _engine.dispose()
    _engine = None
    _session_factory = None


def get_engine() -> Engine:
    """Lazily initialize and cache the validated SQLAlchemy engine from environment configuration."""
    global _engine
    if _engine is None:
        settings = get_settings()
        validated_url = validate_database_url(
            settings.DATABASE_URL,
            allow_sqlite_test=(settings.ENVIRONMENT.lower() in ("test", "testing")),
        )
        connect_args = {"check_same_thread": False} if validated_url.startswith("sqlite:") else {}
        _engine = create_engine(validated_url, pool_pre_ping=True, connect_args=connect_args)
    return _engine


def get_session_factory() -> sessionmaker[Session]:
    """Return a configured SQLAlchemy sessionmaker bound to the active engine."""
    global _session_factory
    if _session_factory is None:
        _session_factory = sessionmaker(
            autocommit=False,
            autoflush=False,
            bind=get_engine(),
        )
    return _session_factory


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a scoped database session."""
    db = get_session_factory()()
    try:
        yield db
    finally:
        db.close()
