"""12. Database persistence, seed idempotency and production configuration (SQLite test DB)."""

import pytest
from sqlalchemy import func, select

from conftest import PDF_BYTES
from app.core.config import Settings, get_settings, validate_production_config
from app.db import seed
from app.db.session import reset_engine, get_session_factory
from app.models.grc import AuditLog, Control, EvidenceItem, EvidenceVersion


@pytest.fixture()
def sqlite_db(tmp_path, monkeypatch):
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{tmp_path / 'rhq_test.db'}")
    get_settings.cache_clear()
    reset_engine()
    yield
    reset_engine()


def _counts():
    db = get_session_factory()()
    try:
        return {
            "controls": db.scalar(select(func.count()).select_from(Control)),
            "evidence": db.scalar(select(func.count()).select_from(EvidenceItem)),
            "versions": db.scalar(select(func.count()).select_from(EvidenceVersion)),
        }
    finally:
        db.close()


def test_seed_is_idempotent(sqlite_db):
    seed.seed_postgres(strict=True)
    first = _counts()
    seed.seed_postgres(strict=True)
    assert _counts() == first
    assert first["controls"] == 15 and first["evidence"] == 25


def test_uploaded_version_and_audit_persist_to_database(sqlite_db, client, auth):
    r = client.post(
        "/api/grc/evidence/EV-006/submissions/upload",
        files={"file": ("p.pdf", PDF_BYTES, "application/pdf")},
        data={"submission_type": "ATTACHMENT"},
        headers=auth("adaeze"),
    )
    assert r.status_code == 200, r.text
    db = get_session_factory()()
    try:
        ver = db.scalar(select(EvidenceVersion).where(EvidenceVersion.evidence_id == "EV-006"))
        assert ver is not None and ver.sha256_digest and ver.storage_backend == "private_local"
        assert db.scalar(
            select(func.count()).select_from(AuditLog).where(AuditLog.action == "EVIDENCE_VERSION_SUBMITTED")
        ) >= 1
    finally:
        db.close()


def test_production_validation_flags_missing_secrets():
    s = Settings(ENVIRONMENT="production", DATABASE_URL=None, SESSION_SECRET_KEY=None, OTP_PEPPER_SECRET=None, CORS_ALLOWED_ORIGINS="")
    problems = " ".join(validate_production_config(s))
    for token in ("DATABASE_URL", "SESSION_SECRET_KEY", "OTP_PEPPER_SECRET", "CORS_ALLOWED_ORIGINS", "storage"):
        assert token in problems


def test_production_validation_passes_when_complete():
    s = Settings(
        ENVIRONMENT="production",
        DATABASE_URL="postgresql://rhq:strongpw@db.internal:5432/remediatehq",
        SESSION_SECRET_KEY="a" * 48,
        OTP_PEPPER_SECRET="b" * 48,
        CORS_ALLOWED_ORIGINS="https://app.example.org",
        STORAGE_BACKEND="local",
    )
    assert validate_production_config(s) == []


def test_development_has_no_blocking_problems():
    assert validate_production_config(Settings(ENVIRONMENT="development")) == []
