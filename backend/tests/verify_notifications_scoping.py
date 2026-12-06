"""Security verification for role-scoped /api/grc/notifications & PII recipient redaction."""

from __future__ import annotations

import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

os.environ["ENVIRONMENT"] = "development"
os.environ["DATABASE_URL"] = ""
os.environ["RESEND_API_KEY"] = ""
os.environ["SMTP_HOST"] = ""

from app.main import app  # noqa: F401
from app.services import grc_service
from app.services.grc_service import _NotificationRecord
from app.services.session_service import _resolve_or_provision_user, create_user_session


def run_all() -> None:
    sa, _ = _resolve_or_provision_user("sa.notif@outlook.com", "SA Notif", default_role="SUPER_ADMIN")
    user_a, _ = _resolve_or_provision_user("alpha.notif@gmail.com", "Alpha User", default_role="USER")
    user_b, _ = _resolve_or_provision_user("beta.notif@gmail.com", "Beta User", default_role="USER")

    _, sa_sess = create_user_session(email=sa.email, auth_provider="PASSKEY", full_name=sa.full_name)
    _, sess_a = create_user_session(email=user_a.email, auth_provider="EMAIL_OTP", full_name=user_a.full_name)
    _, sess_b = create_user_session(email=user_b.email, auth_provider="EMAIL_OTP", full_name=user_b.full_name)

    now = datetime.now(timezone.utc)
    with grc_service._grc_store.lock:
        grc_service._grc_store.notifications.append(
            _NotificationRecord(
                id=uuid4(),
                trigger_type="CASE_COMPLETED_WITH_SOLUTION",
                recipients=[user_a.email, sa.email, "secret.other@paybridge.ng"],
                subject="Alpha Case Resolved",
                summary="Verified solution for Alpha.",
                related_entity_id="EV-901",
                created_at=now,
            )
        )
        grc_service._grc_store.notifications.append(
            _NotificationRecord(
                id=uuid4(),
                trigger_type="NEW_CASE_ASSIGNED",
                recipients=[sa.email, user_b.email],
                subject="Beta Confidential Case",
                summary="Private alert for Beta & Super-Admin.",
                related_entity_id="EV-902",
                created_at=now,
            )
        )

    # 1. Oversight role (SUPER_ADMIN) sees both notifications with full recipient metadata
    sa_list = grc_service.list_notifications(session=sa_sess, limit=50)
    sa_subjects = {n.subject for n in sa_list}
    assert "Alpha Case Resolved" in sa_subjects and "Beta Confidential Case" in sa_subjects
    print("[PASS 1/4] SUPER_ADMIN receives full GRC notification oversight stream.")

    # 2. Standard USER A sees ONLY their own notification, NEVER Beta's
    a_list = grc_service.list_notifications(session=sess_a, limit=50)
    a_subjects = {n.subject for n in a_list}
    assert "Alpha Case Resolved" in a_subjects
    assert "Beta Confidential Case" not in a_subjects
    print("[PASS 2/4] Standard USER A isolated strictly to own notifications (Beta hidden).")

    # 3. Standard USER A's recipients list is PII-redacted (never leaks other recipients' emails)
    alpha_notif = next(n for n in a_list if n.subject == "Alpha Case Resolved")
    assert alpha_notif.recipients == [user_a.email]
    assert "secret.other@paybridge.ng" not in alpha_notif.recipients
    assert sa.email not in alpha_notif.recipients
    print("[PASS 3/4] Standard USER recipient lists strictly PII-redacted to caller email only.")

    # 4. Limit clamping works safely (limit=1 returns at most 1 item)
    limited = grc_service.list_notifications(session=sa_sess, limit=1)
    assert len(limited) == 1
    assert any(n.subject == "Beta Confidential Case" for n in grc_service.list_notifications(session=sess_b, limit=50))
    print("[PASS 4/4] Limit clamping and USER B scoping verified.")
    print("ALL 4/4 NOTIFICATION SCOPING & PII REDACTION CHECKS PASSED.")


if __name__ == "__main__":
    run_all()
