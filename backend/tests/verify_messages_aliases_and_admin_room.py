"""Verification suite for unified contact alias relay, case-to-/messages notifications, and Admin Command Room."""

from __future__ import annotations

import asyncio
import os
import sys
from datetime import date, timedelta
from pathlib import Path
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

os.environ["ENVIRONMENT"] = "development"
os.environ["DATABASE_URL"] = ""
os.environ["RESEND_API_KEY"] = ""
os.environ["SMTP_HOST"] = ""

from app.main import app  # noqa: F401 - verifies entire FastAPI app & schemas import cleanly
from app.schemas.grc import (
    AdminRoomMessageCreate,
    ContactAliasCreate,
    InternalMessageCreate,
    MultiModalIntakeRequest,
    PrivacyConsentSignRequest,
)
from app.services import admin_room_service, grc_service, message_service, privacy_service
from app.services.session_service import (
    _resolve_or_provision_user,
    create_user_session,
    validate_session_token,
)


async def run_all() -> None:
    print("START run_all", flush=True)
    # Capture outbound transactional emails in-memory to verify alias email uniformity
    sent_emails: list[tuple[list[str], str]] = []

    async def _spy_send_email(
        recipients: list[str], subject: str, body: str, settings=None, attachments=None
    ):
        sent_emails.append((list(recipients), subject))
        return "sent_spy"

    message_service.send_transactional_email = _spy_send_email  # type: ignore[assignment]

    # 1. Provision a real Outlook/Gmail user + a Super-Admin user
    real_holder, _ = _resolve_or_provision_user(
        email="adaeze.real@outlook.com",
        full_name="Adaeze Okafor",
        default_role="CONTROL_OWNER",
    )
    super_admin, _ = _resolve_or_provision_user(
        email="samokunribido@outlook.com",
        full_name="Samuel Adeoluwa Okunribido",
        default_role="SUPER_ADMIN",
    )
    regular_user, _ = _resolve_or_provision_user(
        email="customer.user@gmail.com",
        full_name="New FinTech User",
        default_role="USER",
    )

    _, sa_session = create_user_session(
        email=super_admin.email, auth_provider="PASSKEY", full_name=super_admin.full_name
    )
    _, holder_session = create_user_session(
        email=real_holder.email, auth_provider="PASSKEY", full_name=real_holder.full_name
    )
    user_token, user_session = create_user_session(
        email=regular_user.email, auth_provider="EMAIL_OTP", full_name=regular_user.full_name
    )
    privacy_service.sign_privacy_agreement(
        user_session,
        PrivacyConsentSignRequest(
            signed_name=regular_user.full_name,
            accepted_data_processing=True,
            accepted_confidentiality=True,
            accepted_data_rights=True,
        ),
    )
    user_session = validate_session_token(user_token)

    # 2. Explicitly link fictitious @paybridge.ng alias to real_holder
    print("CHECK 1: users & sessions provisioned", flush=True)
    alias = message_service.create_contact_alias(
        sa_session,
        ContactAliasCreate(
            primary_user_id=real_holder.id,
            alias_email="adaeze.okafor@paybridge.ng",
            alias_label="PayBridge Persona",
        ),
    )
    assert alias.alias_email == "adaeze.okafor@paybridge.ng"
    assert alias.primary_user_email == "adaeze.real@outlook.com"

    # 3. Sending message to fictitious @paybridge.ng email relays into real_holder's unified /messages Inbox
    print("CHECK 2: alias linked", flush=True)
    sent_msg = await message_service.send_internal_message(
        sa_session,
        InternalMessageCreate(
            recipient_query="adaeze.okafor@paybridge.ng",
            subject="Unified Alias Relay Verification",
            body="Checking that mail to fictitious @paybridge.ng drops into real Outlook user's inbox.",
        ),
    )
    assert sent_msg.recipient_id == real_holder.id
    assert sent_msg.recipient_email == "adaeze.real@outlook.com"
    assert sent_msg.relayed_from_alias == "adaeze.okafor@paybridge.ng"

    holder_inbox = message_service.get_messages_overview(holder_session).inbox
    assert any(m.id == sent_msg.id for m in holder_inbox), "Relayed message missing from real holder inbox"

    # 4. Submitting a new case drops /messages notifications to assigned owner (with alias relay) + Admins/Super-Admins
    print("CHECK 3: alias message relay verified", flush=True)
    created_case = await grc_service.create_multimodal_intake(
        MultiModalIntakeRequest(
            domain="Access Management",
            title="Test MFA Anomaly Case Submission",
            description="Automated verification of case intake dropping into /messages and email relay.",
            assessment_period="Q4 2026",
            due_date=date.today() + timedelta(days=5),
            entry_notes="Initial case intake notes.",
        ),
        user_session,
    )
    assert created_case.id.startswith("EV-")

    sa_inbox = message_service.get_messages_overview(sa_session).inbox
    assert any(
        created_case.id in m.subject for m in sa_inbox
    ), "Super-Admin did not receive in-app /messages alert on new case submission"

    holder_inbox_after = message_service.get_messages_overview(holder_session).inbox
    assert any(
        created_case.id in m.subject for m in holder_inbox_after
    ), "Assigned owner (relayed from @paybridge.ng) did not receive in-app /messages alert"

    # 5. Admin Command Room: post chat, pin note, and verify automated per-person progress tracker
    print("CHECK 4: case->messages notifications verified", flush=True)
    posted = admin_room_service.post_admin_room_message(
        sa_session,
        AdminRoomMessageCreate(
            content="Please prioritize EV-019 and FND-04 before Friday sync.",
            message_type="TASK_NOTE",
            related_case_id="FND-04",
            is_pinned=True,
        ),
    )
    assert posted.is_pinned is True
    assert posted.related_case_id == "FND-04"

    room = admin_room_service.get_admin_room_overview(sa_session)
    assert any(n.id == posted.id for n in room.pinned_notes)
    assert len(room.work_progress_tracker) > 0
    assert all(0 <= m.completion_pct <= 100 for m in room.work_progress_tracker)

    # Toggle unpin
    unpinned = admin_room_service.toggle_admin_room_pin(sa_session, posted.id)
    assert unpinned.is_pinned is False

    # Verify Resend email spy received the real Outlook email (never only the fictitious @paybridge.ng)
    flat_recipients = [r for recs, _ in sent_emails for r in recs]
    assert "adaeze.real@outlook.com" in flat_recipients, "Real Outlook email was not notified via alias relay"
    assert "samokunribido@outlook.com" in flat_recipients, "Super-Admin real email was not notified on new case"

    # 6. Verify USER sees ONLY team channels (Compliance, Complaints, Enquiries) with zero individual emails, while Super-Admin sees individual emails + teams
    from fastapi import HTTPException

    user_ov = message_service.get_messages_overview(user_session)
    assert user_ov.allowed_recipients == [], f"USER must not see individual emails: {user_ov.allowed_recipients}"
    user_group_ids = [g.id for g in user_ov.recipient_groups]
    assert user_group_ids == ["team:compliance", "team:complaints", "team:enquiries"], user_group_ids
    assert all(g.member_names == [] for g in user_ov.recipient_groups), "USER must not see individual member names"

    blocked_direct = False
    try:
        await message_service.send_internal_message(
            user_session,
            InternalMessageCreate(
                recipient_id=super_admin.id,
                subject="Direct Admin Attempt",
                body="Should be blocked 403 for USER.",
            ),
        )
    except HTTPException as exc:
        blocked_direct = exc.status_code == 403
    assert blocked_direct, "USER direct 1-to-1 admin message should return 403"

    enq_msg = await message_service.send_internal_message(
        user_session,
        InternalMessageCreate(
            recipient_group="team:enquiries",
            subject="General Enquiry",
            body="Need help understanding my onboarding status.",
        ),
    )
    assert enq_msg.delivered_to_group == "Enquiries Team" and enq_msg.delivered_count >= 2

    sa_ov = message_service.get_messages_overview(sa_session)
    assert len(sa_ov.allowed_recipients) > 0, "Super-Admin must still see individual admin/colleague emails"
    assert [g.id for g in sa_ov.recipient_groups] == ["team:compliance", "team:complaints", "team:enquiries"]

    print("ALL 6 UNIFIED ALIAS, CASE->MESSAGES, TEAM CHANNELS & ADMIN ROOM CHECKS PASSED!")


if __name__ == "__main__":
    asyncio.run(run_all())
