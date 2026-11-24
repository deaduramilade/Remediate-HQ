"""Regression check: Cloudflare Turnstile session lock (20m standard / 30m admin).

- Sessions lock 20 minutes (standard users) / 30 minutes (ADMIN, SUPER_ADMIN) after
  sign-in or the last Turnstile resume; protected APIs then return HTTP 423.
- Resuming requires a Turnstile token, resets only the lock window, and never extends
  the absolute non-sliding 24h / 12h expiry.
- Revoked or absolutely expired sessions cannot be resumed (401).

Run:  PYTHONPATH=backend python backend/tests/verify_session_turnstile_lock.py
"""

from __future__ import annotations

import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Coroutine

from fastapi import HTTPException

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import get_settings  # noqa: E402
from app.services import session_service as ss  # noqa: E402

DEV_TURNSTILE_TOKEN = "cf-turnstile-dev-verified"


def _run_coro(coro: Coroutine[Any, Any, Any]) -> Any:
    """Step an async coroutine without creating a ProactorEventLoop socket pair."""
    try:
        coro.send(None)
    except StopIteration as stop:
        return stop.value
    finally:
        coro.close()
    raise RuntimeError("Coroutine yielded unexpectedly during synchronous sandbox verification.")


def _mem_session(session_id):
    return next(s for s in ss._memory_store.sessions_by_hash.values() if s.id == session_id)


def _expect_status(fn, expected: int, label: str) -> None:
    try:
        fn()
    except HTTPException as exc:
        assert exc.status_code == expected, f"{label}: expected {expected}, got {exc.status_code}"
        return
    raise AssertionError(f"{label}: expected HTTP {expected}")


def run() -> None:
    ss._memory_store.reset()
    get_settings.cache_clear()
    settings = get_settings()
    assert settings.ENVIRONMENT.strip().lower() == "development", "Run in development mode"

    # 1. Policy windows: 20m standard, 30m privileged, plus governance status reporting.
    tok, sess = ss.create_user_session("adaeze.okafor@paybridge.ng", "EMAIL_OTP")
    assert sess.lock_policy_minutes == 20 and not sess.is_locked
    assert 19 * 60 < sess.lock_remaining_seconds <= 20 * 60
    atok, asess = ss.create_user_session("dolapo.johnson@paybridge.ng", "EMAIL_OTP")
    assert asess.lock_policy_minutes == 30
    assert 29 * 60 < asess.lock_remaining_seconds <= 30 * 60
    gov = ss.get_governance_status()
    assert gov.standard_user_session_lock_minutes == 20
    assert gov.admin_session_lock_minutes == 30
    print("PASS [1/7]: Lock windows are 20m (user) and 30m (admin)", flush=True)

    # 2. After 21 minutes a standard session is locked -> 423 on protected access + list_all_sessions.
    with ss._memory_store.lock:
        _mem_session(sess.session_id).verified_at = datetime.now(timezone.utc) - timedelta(minutes=21)
    _expect_status(lambda: ss.validate_session_token(tok), 423, "locked user session")
    locked_view = ss.validate_session_token(tok, allow_locked=True)
    assert locked_view.is_locked and locked_view.lock_remaining_seconds == 0
    listed = {item.session_id: item for item in ss.list_all_sessions()}
    assert listed[sess.session_id].is_locked is True and listed[sess.session_id].lock_remaining_seconds == 0
    print("PASS [2/7]: Standard session locks after 20m (HTTP 423 & Super-Admin view)", flush=True)

    # 3. Admin at 21 minutes is still unlocked; at 31 minutes it locks.
    with ss._memory_store.lock:
        _mem_session(asess.session_id).verified_at = datetime.now(timezone.utc) - timedelta(minutes=21)
    assert not ss.validate_session_token(atok).is_locked
    with ss._memory_store.lock:
        _mem_session(asess.session_id).verified_at = datetime.now(timezone.utc) - timedelta(minutes=31)
    _expect_status(lambda: ss.validate_session_token(atok), 423, "locked admin session")
    print("PASS [3/7]: Admin session stays open at 21m and locks after 30m", flush=True)

    # 4. Failed Turnstile challenge keeps session locked (403).
    original_verify = ss.verify_turnstile_token

    async def _fail_turnstile(_token: str, client_ip: str | None = None) -> None:
        raise HTTPException(status_code=403, detail="Turnstile challenge failed.")

    ss.verify_turnstile_token = _fail_turnstile  # type: ignore[assignment]
    try:
        _expect_status(
            lambda: _run_coro(ss.resume_locked_session(tok, "invalid-token", "127.0.0.1")),
            403,
            "failed Turnstile check",
        )
        still_locked = ss.validate_session_token(tok, allow_locked=True)
        assert still_locked.is_locked is True, "Session must stay locked after Turnstile failure"
    finally:
        ss.verify_turnstile_token = original_verify  # type: ignore[assignment]
    print("PASS [4/7]: Failed Turnstile check returns 403 and preserves session lock", flush=True)

    # 5. Resume requires a Turnstile token, unlocks the SAME session, keeps absolute expiry.
    before = ss.validate_session_token(tok, allow_locked=True)
    _expect_status(
        lambda: _run_coro(ss.resume_locked_session(tok, "")), 400, "blank Turnstile token"
    )
    resumed = _run_coro(ss.resume_locked_session(tok, DEV_TURNSTILE_TOKEN, "127.0.0.1"))
    assert resumed.session_id == sess.session_id and not resumed.is_locked
    assert resumed.expires_at == before.expires_at, "Resume must not extend absolute expiry"
    assert 19 * 60 < resumed.lock_remaining_seconds <= 20 * 60
    assert any(e["action"] == "AUTH_SESSION_RESUMED" for e in ss._memory_store.audit_events)
    print("PASS [5/7]: Turnstile resume unlocks same session; 24h cap unchanged; audited", flush=True)

    # 6. Lock never outlives the absolute cap: near expiry, lock_at == expires_at.
    with ss._memory_store.lock:
        m = _mem_session(sess.session_id)
        m.created_at = datetime.now(timezone.utc) - timedelta(hours=23, minutes=55)
        m.expires_at = m.created_at + timedelta(hours=24)
        m.verified_at = datetime.now(timezone.utc)
    near = ss.validate_session_token(tok)
    assert near.lock_at == near.expires_at and near.lock_remaining_seconds <= 5 * 60
    print("PASS [6/7]: Lock window is clamped to the absolute non-sliding expiry", flush=True)

    # 7. Revoked or expired sessions cannot be resumed.
    ss.revoke_session_token(atok)  # logout works even while locked
    _expect_status(
        lambda: _run_coro(ss.resume_locked_session(atok, DEV_TURNSTILE_TOKEN)), 401, "revoked"
    )
    with ss._memory_store.lock:
        m = _mem_session(sess.session_id)
        m.created_at = datetime.now(timezone.utc) - timedelta(hours=25)
        m.expires_at = m.created_at + timedelta(hours=24)
    _expect_status(
        lambda: _run_coro(ss.resume_locked_session(tok, DEV_TURNSTILE_TOKEN)), 401, "expired"
    )
    print("PASS [7/7]: Revoked / expired sessions return 401 on resume", flush=True)
    print("ALL TURNSTILE SESSION LOCK CHECKS PASSED", flush=True)


if __name__ == "__main__":
    run()
