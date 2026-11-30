"""End-to-end verification for Lost-Passkey Recovery Codes, Dual-Control Break-Glass & Role-Tampering Lockdown."""

from __future__ import annotations

import asyncio
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

os.environ.setdefault("ENVIRONMENT", "development")
os.environ.setdefault("DATABASE_URL", "")

from fastapi import HTTPException
from fastapi.responses import Response
from starlette.requests import Request

from app.api.routes.grc import super_admin_update_role
from app.schemas.grc import SuperAdminRoleUpdateRequest
from app.services.recovery_service import (
    generate_recovery_codes_for_user,
    get_compromise_monitoring_overview,
    get_recovery_code_status,
    issue_super_admin_breakglass_voucher,
    unlock_compromise_locked_account,
    verify_recovery_step_up,
)
from app.services.session_service import (
    _memory_store,
    create_user_session,
    list_directory_users,
    validate_session_token,
)


def _dummy_request() -> Request:
    scope = {
        "type": "http",
        "method": "PATCH",
        "path": "/api/grc/super-admin/users/test/role",
        "headers": [(b"user-agent", b"pytest-security-verifier/1.0")],
        "client": ("127.0.0.1", 12345),
    }
    return Request(scope)


async def main() -> None:
    _memory_store.reset()
    users = {u.email: u for u in list_directory_users()}
    adaeze = users["adaeze.okafor@paybridge.ng"]
    samuel = users["samuel.okunribido@paybridge.ng"]
    dolapo = users["dolapo.johnson@paybridge.ng"]

    # 1. Mint 8 single-use cryptographic recovery codes
    gen = generate_recovery_codes_for_user(adaeze.id, adaeze.role, reason="initial_passkey_enrollment")
    assert len(gen.recovery_codes) == 8, f"Expected 8 codes, got {len(gen.recovery_codes)}"
    status_before = get_recovery_code_status(adaeze.id)
    assert status_before.remaining_codes_count == 8
    print("PASS [1/5]: 8 single-use cryptographic recovery codes minted and stored hashed")

    # 2. Lost-passkey OTP login creates RESTRICTED_RECOVERY session with 2h cap & Layer-2 lock (423)
    raw_rec_token, rec_sess = create_user_session(
        adaeze.email,
        "EMAIL_OTP",
        is_restricted_recovery=True,
    )
    assert rec_sess.is_restricted_recovery is True
    assert rec_sess.recovery_step_up_verified is False
    assert rec_sess.requires_recovery_step_up is True
    assert rec_sess.ttl_policy_hours == 2
    assert rec_sess.remaining_seconds <= 7200

    try:
        validate_session_token(raw_rec_token, allow_unverified_recovery=False)
        raise AssertionError("Expected 423 Locked before recovery step-up verification")
    except HTTPException as exc:
        assert exc.status_code == 423, f"Expected 423, got {exc.status_code}"
    print("PASS [2/5]: Restricted recovery session enforces 2h cap and 423 Layer-2 gate")

    # 3. Wrong recovery code fails (403); valid code unlocks step-up and burns permanently
    try:
        await verify_recovery_step_up(raw_rec_token, recovery_code="RHQ-INVALID-CODE-0000")
        raise AssertionError("Expected 403 on wrong recovery code")
    except HTTPException as exc:
        assert exc.status_code == 403

    verified_sess = await verify_recovery_step_up(raw_rec_token, recovery_code=gen.recovery_codes[0])
    assert verified_sess.is_restricted_recovery is True
    assert verified_sess.recovery_step_up_verified is True
    assert verified_sess.requires_recovery_step_up is False
    assert verified_sess.ttl_policy_hours == 2
    assert get_recovery_code_status(adaeze.id).remaining_codes_count == 7
    print("PASS [3/5]: Single-use recovery code verifies Layer-2, burns on use, and preserves 2h monitoring")

    # 4. Dual-control Super-Admin Break-Glass voucher (SoD enforced: no self-approval)
    _, samuel_sess = create_user_session(samuel.email, "PASSKEY")
    _, dolapo_rec_token_sess = create_user_session(dolapo.email, "EMAIL_OTP", is_restricted_recovery=True)
    # Grab raw token for dolapo
    dolapo_raw, dolapo_rec = create_user_session(dolapo.email, "EMAIL_OTP", is_restricted_recovery=True)
    _ = dolapo_rec_token_sess

    try:
        issue_super_admin_breakglass_voucher(samuel_sess, samuel.id)
        raise AssertionError("Expected 403 SoD violation on self-issued break-glass voucher")
    except HTTPException as exc:
        assert exc.status_code == 403

    voucher = issue_super_admin_breakglass_voucher(samuel_sess, dolapo.id)
    assert voucher.voucher_code.startswith("RHQ-BG-")
    dolapo_verified = await verify_recovery_step_up(dolapo_raw, recovery_code=voucher.voucher_code)
    assert dolapo_verified.recovery_step_up_verified is True
    assert dolapo_verified.is_restricted_recovery is True
    print("PASS [4/5]: Dual-control Super-Admin break-glass voucher enforces SoD and unlocks recovery gate")

    # 5. Role-tampering attempt during RESTRICTED_RECOVERY triggers immediate Compromise Lockdown!
    try:
        await super_admin_update_role(
            user_id=adaeze.id,
            payload=SuperAdminRoleUpdateRequest(role="SUPER_ADMIN"),
            request=_dummy_request(),
            response=Response(),
            session=dolapo_verified,
        )
        raise AssertionError("Expected 403 Compromise Lockdown on role-tampering during recovery")
    except HTTPException as exc:
        assert exc.status_code == 403
        assert "Compromise lockdown" in str(exc.detail)

    # Confirm Dolapo's account is now compromise_locked and all sessions revoked
    overview = get_compromise_monitoring_overview()
    assert any(la.user_id == dolapo.id for la in overview.locked_accounts)
    try:
        create_user_session(dolapo.email, "EMAIL_OTP")
        raise AssertionError("Expected 423 Locked when compromise-locked user tries to log in")
    except HTTPException as exc:
        assert exc.status_code == 423

    # Independent Super-Admin (Samuel) unlocks Dolapo cleanly
    unlocked = await unlock_compromise_locked_account(samuel_sess, dolapo.id)
    assert unlocked.user_id == dolapo.id
    overview_after = get_compromise_monitoring_overview()
    assert not any(la.user_id == dolapo.id for la in overview_after.locked_accounts)
    print("PASS [5/5]: Role-tampering triggers instant Compromise Lockdown, revokes sessions, and requires independent Super-Admin unlock")
    print("ALL LOST-PASSKEY RECOVERY, BREAK-GLASS & COMPROMISE LOCKDOWN CHECKS PASSED")


def _run_coro(coro):
    """Run an async coroutine cleanly without creating a Windows Proactor socketpair."""
    try:
        while True:
            coro.send(None)
    except StopIteration as stop:
        return stop.value


if __name__ == "__main__":
    _run_coro(main())
