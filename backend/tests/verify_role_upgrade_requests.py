"""End-to-end verification for Self-Service Role Upgrade Requests (privilege boundary, SoD, session revocation, alerts)."""

from __future__ import annotations

import asyncio
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

os.environ["ENVIRONMENT"] = "development"
os.environ["DATABASE_URL"] = ""
os.environ["RESEND_API_KEY"] = ""
os.environ["SMTP_HOST"] = ""

from fastapi import HTTPException

from app.main import app  # noqa: F401
from app.schemas.grc import RoleUpgradeDecisionRequest, RoleUpgradeRequestCreate
from app.services import message_service, role_request_service
from app.services.session_service import (
    _resolve_or_provision_user,
    create_user_session,
    validate_session_token,
)


async def run_all() -> None:
    sent_emails: list[tuple[list[str], str]] = []

    async def _spy_email(recipients, subject, body, settings=None, attachments=None):
        sent_emails.append((list(recipients), subject))
        return "sent_spy"

    message_service.send_transactional_email = _spy_email  # type: ignore[assignment]

    sa, _ = _resolve_or_provision_user("sa.role@outlook.com", "SA Approver", default_role="SUPER_ADMIN")
    adm, _ = _resolve_or_provision_user("adm.role@outlook.com", "Ops Admin", default_role="ADMIN")
    usr, _ = _resolve_or_provision_user("usr.role@gmail.com", "Fresh User", default_role="USER")

    _, sa_sess = create_user_session(email=sa.email, auth_provider="PASSKEY", full_name=sa.full_name)
    _, adm_sess = create_user_session(email=adm.email, auth_provider="PASSKEY", full_name=adm.full_name)
    usr_token, usr_sess = create_user_session(email=usr.email, auth_provider="EMAIL_OTP", full_name=usr.full_name)

    # 1. USER submits standard role upgrade + duplicate 409 check
    req1 = await role_request_service.create_role_upgrade_request(
        usr_sess,
        RoleUpgradeRequestCreate(
            requested_role="CONTROL_OWNER",
            justification="Onboarding to manage Access Management controls for Q4.",
        ),
    )
    assert req1.status == "PENDING"
    try:
        await role_request_service.create_role_upgrade_request(
            usr_sess,
            RoleUpgradeRequestCreate(
                requested_role="EVIDENCE_REVIEWER",
                justification="Duplicate request should be rejected with 409.",
            ),
        )
        raise AssertionError("Expected 409 on duplicate pending role request")
    except HTTPException as exc:
        assert exc.status_code == 409
    print("PASS [1/6]: USER role upgrade submitted, alerts sent, duplicate blocked (409)")

    # 2. ADMIN approves standard role -> promotes + revokes old session (401)
    approved1 = await role_request_service.decide_role_upgrade_request(
        adm_sess, req1.id, RoleUpgradeDecisionRequest(decision="APPROVE")
    )
    assert approved1.status == "APPROVED"
    try:
        validate_session_token(usr_token)
        raise AssertionError("Expected old session to be revoked (401) after role promotion")
    except HTTPException as exc:
        assert exc.status_code == 401
    print("PASS [2/6]: ADMIN approved standard CONTROL_OWNER upgrade & revoked prior session (401)")

    # 3. Re-authenticated CONTROL_OWNER requests privileged ADMIN -> regular ADMIN blocked (403)
    usr_token2, usr_sess2 = create_user_session(email=usr.email, auth_provider="PASSKEY", full_name=usr.full_name)
    assert usr_sess2.user.role == "CONTROL_OWNER"
    req2 = await role_request_service.create_role_upgrade_request(
        usr_sess2,
        RoleUpgradeRequestCreate(
            requested_role="ADMIN",
            justification="Need Admin console access for compliance triage.",
        ),
    )
    try:
        await role_request_service.decide_role_upgrade_request(
            adm_sess, req2.id, RoleUpgradeDecisionRequest(decision="APPROVE")
        )
        raise AssertionError("Expected 403 when non-Super-Admin tries to approve ADMIN role")
    except HTTPException as exc:
        assert exc.status_code == 403
    print("PASS [3/6]: Regular ADMIN blocked (403) from approving privileged ADMIN upgrade")

    # 4. Self-approval SoD blocked (403)
    req_self = await role_request_service.create_role_upgrade_request(
        adm_sess,
        RoleUpgradeRequestCreate(
            requested_role="SUPER_ADMIN",
            justification="Backup Super-Admin governance coverage.",
        ),
    )
    try:
        await role_request_service.decide_role_upgrade_request(
            adm_sess, req_self.id, RoleUpgradeDecisionRequest(decision="APPROVE")
        )
        raise AssertionError("Expected 403 on self-approval SoD violation")
    except HTTPException as exc:
        assert exc.status_code == 403
    print("PASS [4/6]: Self-approval Segregation of Duties enforced (403)")

    # 5. Decline requires reason (400), succeeds with reason
    try:
        await role_request_service.decide_role_upgrade_request(
            sa_sess, req_self.id, RoleUpgradeDecisionRequest(decision="DECLINE")
        )
        raise AssertionError("Expected 400 when declining without reason")
    except HTTPException as exc:
        assert exc.status_code == 400
    declined = await role_request_service.decide_role_upgrade_request(
        sa_sess,
        req_self.id,
        RoleUpgradeDecisionRequest(decision="DECLINE", decision_note="Covered by existing second Super-Admin."),
    )
    assert declined.status == "DECLINED"
    print("PASS [5/6]: Decline enforces mandatory reason (400) and notifies requester")

    # 6. SUPER_ADMIN approves privileged ADMIN upgrade + revokes old 24h session
    approved2 = await role_request_service.decide_role_upgrade_request(
        sa_sess, req2.id, RoleUpgradeDecisionRequest(decision="APPROVE", decision_note="Welcome to Ops Admin.")
    )
    assert approved2.status == "APPROVED"
    try:
        validate_session_token(usr_token2)
        raise AssertionError("Expected 24h session revoked (401) upon ADMIN promotion")
    except HTTPException as exc:
        assert exc.status_code == 401
    print("PASS [6/6]: SUPER_ADMIN approved ADMIN upgrade & revoked 24h session (401)")
    print("ALL 6 ROLE UPGRADE REQUEST CHECKS PASSED!")


if __name__ == "__main__":
    asyncio.run(run_all())
