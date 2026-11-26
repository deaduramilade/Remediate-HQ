"""Shared pytest fixtures. No real credentials or external services are required."""

from __future__ import annotations

import os
import sys
from pathlib import Path

import pytest

# Must be set before app settings are first imported.
os.environ["ENVIRONMENT"] = "test"
os.environ["SESSION_SECRET_KEY"] = "unit-test-session-secret-0123456789abcdef"
os.environ["OTP_PEPPER_SECRET"] = "unit-test-otp-pepper-0123456789abcdef"
os.environ.pop("DATABASE_URL", None)
for _var in (
    "STORAGE_ENDPOINT_URL",
    "STORAGE_ACCESS_KEY_ID",
    "STORAGE_SECRET_ACCESS_KEY",
    "STORAGE_BUCKET_NAME",
):
    os.environ.pop(_var, None)

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.services import grc_service, session_service, storage_service  # noqa: E402

EMAILS = {
    "adaeze": "adaeze.okafor@paybridge.ng",  # CONTROL_OWNER: CTL-01/02/03/14, EV-001..006, EV-023
    "funke": "funke.adeyemi@paybridge.ng",  # CONTROL_OWNER: EV-009 (Requested), FND-02
    "chinedu": "chinedu.obi@paybridge.ng",  # CONTROL_OWNER: CTL-06, EV-019 (v1 rejected, v2 submitted)
    "musa": "musa.danjuma@paybridge.ng",  # CONTROL_OWNER: FND-04
    "tunde": "tunde.bakare@paybridge.ng",  # EVIDENCE_REVIEWER
    "kemi": "kemi.folarin@paybridge.ng",  # READ_ONLY_AUDITOR
    "dolapo": "dolapo.johnson@paybridge.ng",  # SUPER_ADMIN
}


@pytest.fixture(autouse=True)
def isolated_env(tmp_path, monkeypatch):
    """Fresh settings, fresh in-memory stores and a throw-away private storage directory."""
    monkeypatch.setenv("PRIVATE_STORAGE_DIR", str(tmp_path / "private"))
    monkeypatch.setenv("STORAGE_BACKEND", "local")
    monkeypatch.setenv("MAX_UPLOAD_SIZE_MB", "1")
    get_settings.cache_clear()
    storage_service.set_storage_backend_for_testing(None)
    session_service._memory_store.reset()
    grc_service._grc_store.reset()
    yield
    storage_service.set_storage_backend_for_testing(None)
    get_settings.cache_clear()


@pytest.fixture()
def client():
    from app.main import app

    return TestClient(app)


@pytest.fixture()
def auth():
    """Return Authorization headers for a seeded PayBridge NG user via a real session."""

    def _auth(who: str) -> dict[str, str]:
        token, _ = session_service.create_user_session(EMAILS[who], "EMAIL_OTP")
        return {"Authorization": f"Bearer {token}"}

    return _auth


PDF_BYTES = b"%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n"
