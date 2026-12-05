"""End-to-end verification for /cases Replacement Proof (v2+) & Submitter Attachment Download."""

from __future__ import annotations

import asyncio
import base64
import os
import sys
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

os.environ["ENVIRONMENT"] = "development"
os.environ["DATABASE_URL"] = ""
os.environ["RESEND_API_KEY"] = ""
os.environ["SMTP_HOST"] = ""

from fastapi import HTTPException
from pydantic import ValidationError

from app.main import app  # noqa: F401
from app.schemas.grc import (
    EvidenceReviewDecisionRequest,
    EvidenceSubmissionCreate,
    MultiModalIntakeRequest,
    PrivacyConsentSignRequest,
)
from app.services import grc_service, message_service, privacy_service
from app.services.session_service import _resolve_or_provision_user, create_user_session


async def run_all() -> None:
    async def _spy_email(recipients, subject, body, settings=None, attachments=None):
        return "sent_spy"

    message_service.send_transactional_email = _spy_email  # type: ignore[assignment]

    user_a, _ = _resolve_or_provision_user("submitter.a@gmail.com", "Submitter Alpha", default_role="USER")
    user_b, _ = _resolve_or_provision_user("submitter.b@gmail.com", "Submitter Beta", default_role="USER")
    reviewer, _ = _resolve_or_provision_user("reviewer.cases@outlook.com", "GRC Reviewer", default_role="EVIDENCE_REVIEWER")
    auditor, _ = _resolve_or_provision_user("auditor.cases@outlook.com", "External Auditor", default_role="READ_ONLY_AUDITOR")

    _, sess_a = create_user_session(email=user_a.email, auth_provider="EMAIL_OTP", full_name=user_a.full_name)
    _, sess_b = create_user_session(email=user_b.email, auth_provider="EMAIL_OTP", full_name=user_b.full_name)
    _, sess_rev = create_user_session(email=reviewer.email, auth_provider="PASSKEY", full_name=reviewer.full_name)
    _, sess_aud = create_user_session(email=auditor.email, auth_provider="EMAIL_OTP", full_name=auditor.full_name)

    # Sign mandatory Data Use & Privacy Agreement for test users
    for sess in (sess_a, sess_b):
        privacy_service.sign_privacy_agreement(
            sess,
            PrivacyConsentSignRequest(
                signed_name=sess.user.full_name,
                accepted_data_processing=True,
                accepted_confidentiality=True,
                accepted_data_rights=True,
            ),
            client_ip="127.0.0.1",
            user_agent="verify-suite/1.0",
        )
    _, sess_a = create_user_session(email=user_a.email, auth_provider="EMAIL_OTP", full_name=user_a.full_name)
    _, sess_b = create_user_session(email=user_b.email, auth_provider="EMAIL_OTP", full_name=user_b.full_name)

    v1_bytes = b"%PDF-1.4\n% Case v1 initial proof\n%%EOF\n"
    v2_bytes = b"%PDF-1.4\n% Case v2 replacement proof\n%%EOF\n"

    # 1. USER A submits a new case with v1 PDF attachment & downloads own v1 attachment
    created = await grc_service.create_multimodal_intake(
        MultiModalIntakeRequest(
            domain="Incident Handling",
            title="Suspicious Transfer Alert Proof",
            description="Initial evidence bundle for suspicious settlement alert.",
            assessment_period="Q4 2026",
            due_date=date.today() + timedelta(days=7),
            submission_type="MULTI",
            entry_notes="Initial screenshot and PDF report attached.",
            original_filename="alert_v1.pdf",
            attachment_content_base64=base64.b64encode(v1_bytes).decode("ascii"),
            attachment_mime_type="application/pdf",
        ),
        sess_a,
    )
    assert created.current_version == 1
    assert len(created.versions) == 1
    dl_v1_bytes, dl_v1_mime, dl_v1_name = grc_service.download_protected_attachment_bytes(created.id, 1, sess_a)
    assert dl_v1_bytes == v1_bytes
    assert dl_v1_mime == "application/pdf"
    assert dl_v1_name.endswith(".pdf")
    print("[PASS 1/7] Submitter creates case v1 with PDF and downloads own v1 attachment.")

    # 2. Unrelated USER B blocked (403) from downloading USER A's v1 attachment + audit logged
    try:
        grc_service.download_protected_attachment_bytes(created.id, 1, sess_b)
        raise AssertionError("Expected 403 for unrelated USER B downloading USER A attachment")
    except HTTPException as exc:
        assert exc.status_code == 403
    denied_logs = [
        log for log in grc_service._grc_store.audit_logs
        if log.action == "ATTACHMENT_ACCESS_DENIED" and log.target_id == f"{created.id}-v1" and log.actor_id == user_b.id
    ]
    assert len(denied_logs) >= 1
    print("[PASS 2/7] Unrelated USER B blocked (403) from downloading attachment with ATTACHMENT_ACCESS_DENIED audit log.")

    # 3. Unrelated USER B blocked (403) from submitting v2 replacement on USER A's case
    try:
        grc_service.submit_evidence_version(
            created.id,
            EvidenceSubmissionCreate(submission_type="ENTRY", entry_notes="Unauthorized spoofed update"),
            sess_b,
        )
        raise AssertionError("Expected 403 for unrelated USER B appending to USER A case")
    except HTTPException as exc:
        assert exc.status_code == 403
    print("[PASS 3/7] Unrelated USER B blocked (403) from appending replacement proof to USER A's case.")

    # 4. Standard USER B blocked (403) from reviewing evidence
    try:
        await grc_service.review_evidence_item(
            created.id,
            EvidenceReviewDecisionRequest(status="Accepted", reviewer_comment="Self-elevation attempt"),
            sess_b,
        )
        raise AssertionError("Expected 403 for standard USER attempting evidence review")
    except HTTPException as exc:
        assert exc.status_code == 403
    print("[PASS 4/7] Standard USER blocked (403) from approving/rejecting evidence.")

    # 5. Reviewer rejects v1 -> empty/non-HTTPS v2 rejected (400) -> valid v2 submitted & v1 preserved
    rejected = await grc_service.review_evidence_item(
        created.id,
        EvidenceReviewDecisionRequest(
            status="Rejected",
            reviewer_comment="Missing timestamp header on page 2; please upload updated PDF.",
        ),
        sess_rev,
    )
    assert rejected.status == "Rejected"

    # Empty payload -> ValidationError at schema boundary
    try:
        EvidenceSubmissionCreate(submission_type="ENTRY")
        raise AssertionError("Expected ValidationError on empty replacement submission")
    except ValidationError:
        pass

    # Non-HTTPS link -> 400
    try:
        grc_service.submit_evidence_version(
            created.id,
            EvidenceSubmissionCreate(submission_type="LINK", external_link="http://insecure.example.com/proof"),
            sess_a,
        )
        raise AssertionError("Expected 400 on non-HTTPS external link")
    except HTTPException as exc:
        assert exc.status_code == 400

    # Valid v2 replacement
    replaced = grc_service.submit_evidence_version(
        created.id,
        EvidenceSubmissionCreate(
            submission_type="MULTI",
            entry_notes="Uploaded updated PDF with full WAT timestamp header.",
            external_link="https://vault.paybridge.ng/cases/proof-v2",
            original_filename="alert_v2_fixed.pdf",
            attachment_content_base64=base64.b64encode(v2_bytes).decode("ascii"),
            attachment_mime_type="application/pdf",
        ),
        sess_a,
    )
    assert replaced.current_version == 2
    assert replaced.status == "Submitted"
    assert len(replaced.versions) == 2
    v1_rec = next(v for v in replaced.versions if v.version_number == 1)
    v2_rec = next(v for v in replaced.versions if v.version_number == 2)
    assert v1_rec.review_decision == "Rejected"
    assert "timestamp header" in (v1_rec.reviewer_comment or "")
    assert v2_rec.original_filename == "alert_v2_fixed.pdf"

    dl_v2_bytes, _, _ = grc_service.download_protected_attachment_bytes(created.id, 2, sess_a)
    assert dl_v2_bytes == v2_bytes
    print("[PASS 5/7] Replacement v2 appends cleanly, retains v1 + rejection comment, validates input, and downloads v2.")

    # 6. Reviewer accepts v2 -> control effectiveness NOT auto-marked Effective -> USER A blocked (409) from v3
    ctl_before = grc_service._grc_store.controls[created.control_id].effectiveness_status
    accepted = await grc_service.review_evidence_item(
        created.id,
        EvidenceReviewDecisionRequest(status="Accepted", reviewer_comment="Timestamp verified."),
        sess_rev,
    )
    assert accepted.status == "Accepted"
    assert grc_service._grc_store.controls[created.control_id].effectiveness_status == ctl_before
    try:
        grc_service.submit_evidence_version(
            created.id,
            EvidenceSubmissionCreate(submission_type="ENTRY", entry_notes="Post-acceptance edit"),
            sess_a,
        )
        raise AssertionError("Expected 409 for USER submitting replacement on Accepted case")
    except HTTPException as exc:
        assert exc.status_code == 409
    print("[PASS 6/7] Acceptance preserves effectiveness decoupling and blocks USER v3 mutation (409).")

    # 7. READ_ONLY_AUDITOR blocked (403) from submitting replacement, allowed to download attachment
    try:
        grc_service.submit_evidence_version(
            created.id,
            EvidenceSubmissionCreate(submission_type="ENTRY", entry_notes="Auditor write attempt"),
            sess_aud,
        )
        raise AssertionError("Expected 403 for READ_ONLY_AUDITOR submitting replacement")
    except HTTPException as exc:
        assert exc.status_code == 403
    aud_bytes, _, _ = grc_service.download_protected_attachment_bytes(created.id, 2, sess_aud)
    assert aud_bytes == v2_bytes
    print("[PASS 7/7] READ_ONLY_AUDITOR blocked from writing (403) while permitted to inspect attachment.")
    print("ALL 7/7 CASE REPLACEMENT & DOWNLOAD CHECKS PASSED.")


if __name__ == "__main__":
    asyncio.run(run_all())
