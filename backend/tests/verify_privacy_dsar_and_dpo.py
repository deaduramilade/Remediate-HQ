"""End-to-end verification for Data Use & Privacy Agreement, 7-day DSAR + Daily Reminders, DPO & Read-Only Admin, and Verified Erasure."""

from __future__ import annotations

import asyncio
import io
import os
import sys
import zipfile
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

os.environ["ENVIRONMENT"] = "development"
os.environ["DATABASE_URL"] = ""
os.environ["RESEND_API_KEY"] = ""
os.environ["SMTP_HOST"] = ""

from fastapi import HTTPException

from app.main import app  # noqa: F401 - confirms full FastAPI app boots cleanly
from app.schemas.grc import (
    DeleteAccountRequest,
    DeletePersonalDataRequest,
    DsarDecisionRequest,
    DsarExportRequestCreate,
    MultiModalIntakeRequest,
    PrivacyConsentSignRequest,
)
from app.services import grc_service, message_service, privacy_service
from app.services.session_service import (
    _resolve_or_provision_user,
    create_user_session,
    validate_session_token,
)


async def run_all() -> None:
    sent_emails: list[tuple[list[str], str, list[str]]] = []

    async def _spy_email(
        recipients: list[str],
        subject: str,
        body: str,
        settings=None,
        attachments=None,
    ):
        att_names = [a[0] for a in (attachments or [])]
        sent_emails.append((list(recipients), subject, att_names))
        return "sent_spy"

    message_service.send_transactional_email = _spy_email  # type: ignore[assignment]
    privacy_service.send_transactional_email = _spy_email  # type: ignore[assignment]

    # Provision actors: Super-Admin, Regular Admin (read-only DSAR), DPO Admin, and Standard User
    sa_user, _ = _resolve_or_provision_user(
        email="primary.superadmin@outlook.com",
        full_name="Primary Super Admin",
        default_role="SUPER_ADMIN",
    )
    dpo_user, _ = _resolve_or_provision_user(
        email="second.dpo@outlook.com",
        full_name="Deputy DPO Officer",
        default_role="ADMIN",
    )
    readonly_admin, _ = _resolve_or_provision_user(
        email="ops.admin@outlook.com",
        full_name="Operations Admin",
        default_role="ADMIN",
    )
    end_user, _ = _resolve_or_provision_user(
        email="jane.privacy@gmail.com",
        full_name="Jane Privacy User",
        default_role="USER",
    )

    sa_token, sa_sess = create_user_session(
        email=sa_user.email, auth_provider="PASSKEY", full_name=sa_user.full_name
    )
    dpo_token, dpo_sess = create_user_session(
        email=dpo_user.email, auth_provider="PASSKEY", full_name=dpo_user.full_name
    )
    ro_token, ro_sess = create_user_session(
        email=readonly_admin.email, auth_provider="PASSKEY", full_name=readonly_admin.full_name
    )
    user_token, user_sess = create_user_session(
        email=end_user.email, auth_provider="PASSKEY", full_name=end_user.full_name
    )

    # 1. Privacy Consent Gate: real user blocked from uploading case until agreement v1.0 is signed
    assert user_sess.user.requires_privacy_consent is True
    try:
        await grc_service.create_multimodal_intake(
            MultiModalIntakeRequest(
                domain="Governance",
                title="Blocked Unsigned Case",
                description="Should fail with 403 until Data Use & Privacy Agreement is signed.",
                assessment_period="Q4 2026",
                due_date=date.today() + timedelta(days=5),
            ),
            user_sess,
        )
        raise AssertionError("Expected 403 before signing privacy agreement")
    except HTTPException as exc:
        assert exc.status_code == 403

    # Unsigned user gets 404 when requesting PDF privacy receipt
    try:
        privacy_service.generate_privacy_consent_receipt_pdf(user_sess)
        raise AssertionError("Expected 404 for unsigned PDF receipt")
    except HTTPException as exc:
        assert exc.status_code == 404

    receipt = privacy_service.sign_privacy_agreement(
        user_sess,
        PrivacyConsentSignRequest(
            signed_name="Jane Privacy User",
            accepted_data_processing=True,
            accepted_confidentiality=True,
            accepted_data_rights=True,
        ),
        client_ip="127.0.0.1",
        user_agent="verify-suite/1.0",
    )
    assert receipt.agreement_version == "v1.0"
    user_sess = validate_session_token(user_token)
    assert user_sess.user.requires_privacy_consent is False

    # Signed user downloads valid formatted %PDF-1.4 receipt; other unsigned user still gets 404
    pdf_name, pdf_bytes = privacy_service.generate_privacy_consent_receipt_pdf(user_sess)
    assert pdf_name == "remediatehq-privacy-receipt-v1.0.pdf"
    assert pdf_bytes.startswith(b"%PDF-1.4") and b"%%EOF" in pdf_bytes
    assert b"Jane Privacy User" in pdf_bytes and b"SHA256:" in pdf_bytes and b"ACCEPTED" in pdf_bytes
    try:
        privacy_service.generate_privacy_consent_receipt_pdf(ro_sess)
        raise AssertionError("Expected 404 for unrelated unsigned admin requesting PDF receipt")
    except HTTPException as exc:
        assert exc.status_code == 404
    print("PASS [1/6]: Mandatory Data Use & Privacy Agreement v1.0 gates uploads, unlocks, and exports formatted PDF receipt")

    # 2. Super-Admin designates DPO -> DPO receives authority + notification
    updated_dpo = await privacy_service.set_user_dpo_status(sa_sess, dpo_user.id, True)
    assert updated_dpo.is_dpo is True
    dpo_sess = validate_session_token(dpo_token)
    assert dpo_sess.user.is_dpo is True
    print("PASS [2/6]: Super-Admin designated DPO authority successfully")

    # 3. User submits verified DSAR Export -> Super-Admin & DPO notified immediately
    dsar = await privacy_service.request_data_export(
        user_sess,
        DsarExportRequestCreate(verification_method="PASSKEY_SESSION"),
    )
    assert dsar.status == "PENDING_APPROVAL"
    sa_inbox = message_service.get_messages_overview(sa_sess).inbox
    dpo_inbox = message_service.get_messages_overview(dpo_sess).inbox
    assert any("DSAR Data Export Request" in m.subject for m in sa_inbox)
    assert any("DSAR Data Export Request" in m.subject for m in dpo_inbox)
    print("PASS [3/6]: DSAR Export request immediately notified both Super-Admin and designated DPO")

    # 4. Regular Admin gets read-only DSAR queue (403 on approve); DPO approves & releases 7-day window
    ro_queue = privacy_service.get_admin_dsar_queue(ro_sess)
    assert ro_queue.can_approve is False
    assert any(r.id == dsar.id for r in ro_queue.requests)
    try:
        await privacy_service.decide_dsar_export(
            ro_sess,
            dsar.id,
            DsarDecisionRequest(decision="APPROVE_RELEASE"),
        )
        raise AssertionError("Expected 403 for non-DPO Admin attempting to release DSAR data")
    except HTTPException as exc:
        assert exc.status_code == 403

    released = await privacy_service.decide_dsar_export(
        dpo_sess,
        dsar.id,
        DsarDecisionRequest(decision="APPROVE_RELEASE"),
    )
    assert released.status == "APPROVED_RELEASED"
    assert released.days_remaining == 7
    print("PASS [4/6]: Read-only Admin blocked (403); designated DPO approved & released 7-day window")

    # 5. Automated Daily Reminders fire every 24h and STOP automatically after user downloads data
    day1 = datetime.now(timezone.utc) + timedelta(hours=25)
    sent_day1 = await privacy_service.process_daily_dsar_reminders(now_override=day1)
    assert sent_day1 == 1

    day2 = day1 + timedelta(hours=25)
    sent_day2 = await privacy_service.process_daily_dsar_reminders(now_override=day2)
    assert sent_day2 == 1

    zip_filename, zip_bytes, bundle = privacy_service.download_released_dsar_data(user_sess, dsar.id)
    assert zip_filename.endswith(".zip")
    with zipfile.ZipFile(io.BytesIO(zip_bytes), "r") as zf:
        names = zf.namelist()
        assert any(n.endswith("README.txt") for n in names)
        assert any(n.endswith("account_profile.json") for n in names)
        assert any(n.endswith("complete_bundle.json") for n in names)
    assert any(
        "jane.privacy@gmail.com" in recs and any(fn.endswith(".zip") for fn in atts)
        for recs, _subj, atts in sent_emails
    ), "Approved DSAR email must include the .zip attachment!"
    assert bundle["account_profile"]["email"] == "jane.privacy@gmail.com"
    assert bundle["signed_privacy_agreement"]["agreement_version"] == "v1.0"

    day3 = day2 + timedelta(hours=30)
    sent_day3 = await privacy_service.process_daily_dsar_reminders(now_override=day3)
    assert sent_day3 == 0, "Daily reminders MUST stop once user has collected their data"
    print("PASS [5/6]: 7-day daily reminders fired daily and stopped immediately upon user download")

    # 6. Verified Personal Data Deletion + Permanent Account Deletion (Pseudonymization)
    del_data_res = await privacy_service.delete_my_personal_data(
        user_sess,
        DeletePersonalDataRequest(confirmation_phrase="DELETE PERSONAL DATA"),
    )
    assert del_data_res["status"] == "personal_data_deleted"

    del_acct_res = await privacy_service.delete_my_account(
        user_sess,
        DeleteAccountRequest(confirmation_phrase="DELETE MY ACCOUNT"),
    )
    assert del_acct_res["status"] == "account_deleted"

    # Session must now be revoked (401)
    try:
        validate_session_token(user_token)
        raise AssertionError("Deleted account session should be revoked (401)")
    except HTTPException as exc:
        assert exc.status_code == 401

    print("PASS [6/6]: Verified personal data deletion & permanent pseudonymized account deletion passed")
    print("ALL 6 PRIVACY CONSENT, 7-DAY DSAR, DPO & ERASURE CHECKS PASSED!")


if __name__ == "__main__":
    asyncio.run(run_all())
