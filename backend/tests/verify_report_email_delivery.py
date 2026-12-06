"""Security & end-to-end verification for /reports direct email attachment delivery."""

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
from app.schemas.grc import ReportEmailRequest
from app.services import grc_service
from app.services.session_service import _resolve_or_provision_user, create_user_session


async def run_all() -> None:
    sent: list[tuple[list[str], str, str, list[tuple[str, bytes, str]]]] = []

    async def _spy_email(recipients, subject, body, settings=None, attachments=None):
        sent.append((list(recipients), subject, body, list(attachments or [])))
        return "sent_spy"

    grc_service.send_transactional_email = _spy_email  # type: ignore[assignment]

    sa, _ = _resolve_or_provision_user("sa.rep@outlook.com", "SA Reporter", default_role="SUPER_ADMIN")
    co, _ = _resolve_or_provision_user("co.rep@outlook.com", "Owner Reporter", default_role="CONTROL_OWNER")
    usr, _ = _resolve_or_provision_user("usr.rep@gmail.com", "Standard User", default_role="USER")

    _, sa_sess = create_user_session(email=sa.email, auth_provider="PASSKEY", full_name=sa.full_name)
    _, co_sess = create_user_session(email=co.email, auth_provider="EMAIL_OTP", full_name=co.full_name)
    _, usr_sess = create_user_session(email=usr.email, auth_provider="EMAIL_OTP", full_name=usr.full_name)

    # 1. Standard USER blocked (403)
    try:
        await grc_service.email_compliance_report(ReportEmailRequest(type="assurance_report", format="pdf"), usr_sess)
        raise AssertionError("Expected 403 for standard USER emailing report")
    except HTTPException as exc:
        assert exc.status_code == 403
    print("[PASS 1/6] Standard USER blocked (403 Forbidden) from emailing GRC reports.")

    # 2. CONTROL_OWNER blocked (403) from emailing another user, allowed to email self (CSV)
    try:
        await grc_service.email_compliance_report(
            ReportEmailRequest(type="evidence_index", format="csv", recipient_email=sa.email),
            co_sess,
        )
        raise AssertionError("Expected 403 for CONTROL_OWNER emailing another user")
    except HTTPException as exc:
        assert exc.status_code == 403

    res_co = await grc_service.email_compliance_report(
        ReportEmailRequest(type="evidence_index", format="csv"),
        co_sess,
    )
    assert res_co.recipient_email == co.email and res_co.filename.endswith(".csv")
    assert len(sent) == 1 and len(sent[0][3]) == 1 and sent[0][3][0][0].endswith(".csv")
    print("[PASS 2/6] Non-privileged GRC role restricted to own email (403 cross-recipient) & delivers CSV attachment.")

    # 3. Open-relay blocked (400) for unregistered external address even for SUPER_ADMIN
    try:
        await grc_service.email_compliance_report(
            ReportEmailRequest(type="assurance_report", format="pdf", recipient_email="stranger@evil.example"),
            sa_sess,
        )
        raise AssertionError("Expected 400 open-relay block on unregistered external email")
    except HTTPException as exc:
        assert exc.status_code == 400
    print("[PASS 3/6] Open-relay blocked (400) on unregistered external recipient email.")

    # 4. SUPER_ADMIN emails filtered PDF to registered user + XSS note sanitized + REPORT_EMAILED audited
    sent.clear()
    res_sa = await grc_service.email_compliance_report(
        ReportEmailRequest(
            type="assurance_report",
            format="pdf",
            recipient_email=co.email,
            note="<script>xss</script>Q4 executive review",
        ),
        sa_sess,
    )
    assert res_sa.recipient_email == co.email and res_sa.filename.endswith(".pdf")
    assert len(sent) == 1
    _, _, body, atts = sent[0]
    assert "<" not in body and ">" not in body and "Q4 executive review" in body
    assert atts[0][1].startswith(b"%PDF-1.4") and b"%%EOF" in atts[0][1]
    assert any(
        log.action == "REPORT_EMAILED" and log.actor_id == sa.id
        for log in grc_service._grc_store.audit_logs
    )
    print("[PASS 4/6] SUPER_ADMIN delivers valid %PDF-1.4 attachment, sanitizes note, and logs REPORT_EMAILED.")

    # 5. Rate limit: 5 sends per 15m -> 6th blocked with 429
    for _ in range(4):
        await grc_service.email_compliance_report(ReportEmailRequest(type="assurance_report", format="csv"), sa_sess)
    try:
        await grc_service.email_compliance_report(ReportEmailRequest(type="assurance_report", format="csv"), sa_sess)
        raise AssertionError("Expected 429 rate limit on 6th report email in 15m")
    except HTTPException as exc:
        assert exc.status_code == 429
    print("[PASS 5/6] Report email rate limit enforced (429 Too Many Requests on 6th send).")

    # 6. Failsafe: transport failure returns clean 503 instead of silent false-positive
    async def _boom_email(*args, **kwargs):
        raise RuntimeError("Simulated SMTP outage")

    grc_service.send_transactional_email = _boom_email  # type: ignore[assignment]
    try:
        await grc_service.email_compliance_report(ReportEmailRequest(type="assurance_report", format="pdf"), co_sess)
        raise AssertionError("Expected 503 when email transport fails")
    except HTTPException as exc:
        assert exc.status_code == 503
    print("[PASS 6/6] Transport outage failsafe returns clean 503 Service Unavailable.")
    print("ALL 6/6 REPORT EMAIL DELIVERY SECURITY CHECKS PASSED.")


if __name__ == "__main__":
    asyncio.run(run_all())
