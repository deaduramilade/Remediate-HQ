"""Regression check: session countdown must never exceed the user's CURRENT role TTL.

Bug fixed: a user whose role became ADMIN / SUPER_ADMIN while holding a 24h session
saw "23h left" next to a "12h policy" badge (expected "11h left" or less).

Run:  PYTHONPATH=backend python backend/tests/verify_session_ttl_clamp.py
"""

from __future__ import annotations

import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

from fastapi import HTTPException

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import get_settings  # noqa: E402
from app.services import session_service as ss  # noqa: E402


def run() -> None:
    ss._memory_store.reset()
    get_settings.cache_clear()

    # 1. Standard user keeps the full 24h window (no regression).
    owner_tok, owner_sess = ss.create_user_session("adaeze.okafor@paybridge.ng", "EMAIL_OTP")
    owner_live = ss.validate_session_token(owner_tok)
    assert owner_live.ttl_policy_hours == 24
    assert 23 * 3600 < owner_live.remaining_seconds <= 24 * 3600
    print("PASS [1/4]: Standard user session still counts down from 24h", flush=True)

    # 2. Role elevated WITHOUT session revocation -> countdown clamps to 12h.
    tok, sess = ss.create_user_session("chinedu.obi@paybridge.ng", "EMAIL_OTP")
    assert sess.ttl_policy_hours == 24 and sess.remaining_seconds > 23 * 3600
    with ss._memory_store.lock:
        ss._memory_store.users_by_id[sess.user.id].role = "ADMIN"
    elevated = ss.validate_session_token(tok)
    assert elevated.ttl_policy_hours == 12
    assert elevated.remaining_seconds <= 12 * 3600, (
        f"Admin countdown must be <= 12h, got {elevated.remaining_seconds // 3600}h"
    )
    assert elevated.remaining_seconds > 11 * 3600
    assert elevated.expires_at <= elevated.created_at + timedelta(hours=12)
    print("PASS [2/4]: Elevated role clamps countdown to <= 12h (never '23h')", flush=True)

    # 3. Elevated role + session older than 12h -> hard 401, not "11h left".
    tok2, sess2 = ss.create_user_session("funke.adeyemi@paybridge.ng", "EMAIL_OTP")
    with ss._memory_store.lock:
        ss._memory_store.users_by_id[sess2.user.id].role = "SUPER_ADMIN"
        mem_sess = next(
            s for s in ss._memory_store.sessions_by_hash.values() if s.id == sess2.session_id
        )
        mem_sess.created_at = datetime.now(timezone.utc) - timedelta(hours=13)
        mem_sess.expires_at = mem_sess.created_at + timedelta(hours=24)
    try:
        ss.validate_session_token(tok2)
        raise AssertionError("Expected HTTP 401: SUPER_ADMIN session older than 12h")
    except HTTPException as exc:
        assert exc.status_code == 401
    print("PASS [3/4]: Privileged session older than 12h is rejected with 401", flush=True)

    # 4. Seeded privileged accounts always get <= 12h from the start.
    for email in ("dolapo.johnson@paybridge.ng", "samuel.okunribido@paybridge.ng"):
        t, s = ss.create_user_session(email, "EMAIL_OTP")
        live = ss.validate_session_token(t)
        assert s.ttl_policy_hours == 12 and live.remaining_seconds <= 12 * 3600
    print("PASS [4/4]: Super-Admin accounts start at <= 12h", flush=True)
    print("ALL SESSION TTL CLAMP CHECKS PASSED", flush=True)


if __name__ == "__main__":
    run()

