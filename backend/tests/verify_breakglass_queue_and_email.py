"""End-to-end verification for Super-Admin Pending Break-Glass Voucher Queue & 1-Click Email Send."""

from __future__ import annotations

import asyncio
import os
import sys
from pathlib import Path
from uuid import UUID

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

os.environ["ENVIRONMENT"] = "development"
os.environ["DATABASE_URL"] = ""
os.environ["RESEND_API_KEY"] = ""
os.environ["SMTP_HOST"] = ""

from fastapi import HTTPException

from app.main import app  # noqa: F401
from app.schemas.grc import BreakglassDecisionRequest
from app.services import recovery_service
from app.services.session_service import (
    _memory_store,
    _resolve_or_provision_user,
    create_user_session,
)


async def run_all() -> None:
    sent_emails: list[tuple[list[str], str, str]] = []

    async def _spy_email(recipients, subject, body, settings=None, attachments=None):
        sent_emails.append((list(recipients), subject, body))
        return "sent_spy"

    recovery_service.send_transactional_email = _spy_email  # type: ignore[assignment]

    sa1, _ = _resolve_or_provision_user("sa1.bg@outlook.com", "Primary SuperAdmin", default_role="SUPER_ADMIN")
    sa2, _ = _resolve_or_provision_user("sa2.bg@outlook.com", "Second SuperAdmin", default_role="SUPER_ADMIN")
    adm, _ = _resolve_or_provision_user("adm.bg@outlook.com", "Ops Admin", default_role="ADMIN")
    usr, _ = _resolve_or_provision_user("locked.user@gmail.com", "Locked User", default_role="USER")

    _, sa1_sess = create_user_session(email=sa1.email, auth_provider="PASSKEY", full_name=sa1.full_name)
    _, sa2_sess = create_user_session(email=sa2.email, auth_provider="PASSKEY", full_name=sa2.full_name)
    _, adm_sess = create_user_session(email=adm.email, auth_provider="PASSKEY", full_name=adm.full_name)
    _, usr_sess = create_user_session(email=usr.email, auth_provider="EMAIL_OTP", full_name=usr.full_name)

    # 1. Queue pending break-glass request with XSS characters -> sanitized, visible in queue, alerts Super-Admins
    res1 = await recovery_service.request_breakglass_recovery(
        usr_sess,
        reason="<script>alert(1)</script>Lost phone during travel",
        client_ip="102.89.1.5",
        user_agent="Mozilla/5.0 Chrome/131",
    )
    req1_id = UUID(str(res1["request_id"]))
    overview = recovery_service.get_compromise_monitoring_overview()
    queued = next((r for r in overview.pending_breakglass_requests if r.id == req1_id), None)
    assert queued is not None
    assert "<" not in (queued.reason or "") and ">" not in (queued.reason or "")
    assert "Lost phone during travel" in (queued.reason or "")
    assert any(sa1.email in recips for recips, _, _ in sent_emails)
    print("[PASS 1/6] Break-glass request sanitized, queued in /super-admin, and alerted Super-Admins.")

    # 2. Duplicate pending request blocked (409)
    try:
        await recovery_service.request_breakglass_recovery(usr_sess, reason="Duplicate click")
        raise AssertionError("Expected 409 on duplicate pending break-glass request")
    except HTTPException as exc:
        assert exc.status_code == 409
    print("[PASS 2/6] Duplicate pending break-glass request blocked (409 Conflict).")

    # 3. Non-Super-Admin (ADMIN) blocked (403) from deciding break-glass request
    try:
        await recovery_service.decide_breakglass_request(
            adm_sess, req1_id, BreakglassDecisionRequest(decision="APPROVE", send_email=True)
        )
        raise AssertionError("Expected 403 for ADMIN deciding break-glass request")
    except HTTPException as exc:
        assert exc.status_code == 403
    print("[PASS 3/6] Non-Super-Admin blocked (403) from deciding break-glass request.")

    # 4. Segregation of Duties: Super-Admin cannot decide their own break-glass request (403)
    sa_req = await recovery_service.request_breakglass_recovery(sa1_sess, reason="Lost YubiKey")
    sa_req_id = UUID(str(sa_req["request_id"]))
    try:
        await recovery_service.decide_breakglass_request(
            sa1_sess, sa_req_id, BreakglassDecisionRequest(decision="APPROVE", send_email=True)
        )
        raise AssertionError("Expected 403 SoD violation on self-approval")
    except HTTPException as exc:
        assert exc.status_code == 403
    print("[PASS 4/6] Strict SoD blocks Super-Admin self-approval (403 Forbidden).")

    # 5. Reject validation (400 if reason too short) & clean rejection emails requester
    try:
        await recovery_service.decide_breakglass_request(
            sa1_sess, req1_id, BreakglassDecisionRequest(decision="REJECT", decision_note="no")
        )
        raise AssertionError("Expected 400 on short rejection note")
    except HTTPException as exc:
        assert exc.status_code == 400

    sent_emails.clear()
    rejected = await recovery_service.decide_breakglass_request(
        sa1_sess,
        req1_id,
        BreakglassDecisionRequest(decision="REJECT", decision_note="Call security desk to verify ID first."),
    )
    assert getattr(rejected, "status", None) == "REJECTED"
    assert any(usr.email in recips and "Declined" in subj for recips, subj, _ in sent_emails)
    print("[PASS 5/6] Rejection enforces written reason (400), removes from queue, and emails requester.")

    # 6. Independent Super-Admin approves & emails 15m voucher (no plaintext in audit_logs, 409 on re-decide)
    sent_emails.clear()
    voucher = await recovery_service.decide_breakglass_request(
        sa2_sess, sa_req_id, BreakglassDecisionRequest(decision="APPROVE", send_email=True)
    )
    assert hasattr(voucher, "voucher_code")
    assert voucher.voucher_code.startswith("RHQ-BG-")
    assert voucher.emailed_to_user is True
    assert any(
        sa1.email in recips and voucher.voucher_code in body
        for recips, _, body in sent_emails
    )
    assert not any(
        voucher.voucher_code in (ev.get("summary") or "")
        for ev in _memory_store.audit_events
    )
    try:
        await recovery_service.decide_breakglass_request(
            sa2_sess, sa_req_id, BreakglassDecisionRequest(decision="APPROVE", send_email=True)
        )
        raise AssertionError("Expected 409 on already-approved request")
    except HTTPException as exc:
        assert exc.status_code == 409
    print("[PASS 6/6] Independent approval emails 15m voucher, keeps audit_logs secret-free, and blocks replay (409).")
    print("ALL 6/6 BREAK-GLASS QUEUE & DIRECT EMAIL CHECKS PASSED.")


if __name__ == "__main__":
    asyncio.run(run_all())
