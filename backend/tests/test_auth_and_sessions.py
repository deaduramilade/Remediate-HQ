"""1. Authentication and session expiry."""

from datetime import datetime, timedelta, timezone

import pytest
from fastapi import HTTPException

from app.services import session_service as ss


def test_unauthenticated_requests_are_401(client):
    for path in ("/api/grc/dashboard", "/api/grc/evidence", "/api/grc/controls", "/api/grc/findings"):
        assert client.get(path).status_code == 401


def test_garbage_token_is_401(client):
    r = client.get("/api/grc/evidence", headers={"Authorization": "Bearer not-a-real-token"})
    assert r.status_code == 401


def test_valid_session_is_accepted(client, auth):
    assert client.get("/api/grc/evidence", headers=auth("adaeze")).status_code == 200


def test_expired_session_is_401(client):
    token, _ = ss.create_user_session("adaeze.okafor@paybridge.ng", "EMAIL_OTP")
    record = next(iter(ss._memory_store.sessions_by_hash.values()))
    record.expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
    r = client.get("/api/grc/evidence", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 401


def test_revoked_session_is_401(client):
    token, _ = ss.create_user_session("adaeze.okafor@paybridge.ng", "EMAIL_OTP")
    ss.revoke_session_token(token)
    r = client.get("/api/grc/evidence", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 401


def test_session_ttls_are_role_based():
    _, owner = ss.create_user_session("adaeze.okafor@paybridge.ng", "EMAIL_OTP")
    _, admin = ss.create_user_session("dolapo.johnson@paybridge.ng", "EMAIL_OTP")
    assert owner.ttl_policy_hours == 24
    assert admin.ttl_policy_hours == 12


def test_empty_token_rejected():
    with pytest.raises(HTTPException) as exc:
        ss.validate_session_token("")
    assert exc.value.status_code == 401
