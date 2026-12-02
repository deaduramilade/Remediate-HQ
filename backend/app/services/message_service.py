"""Authenticated internal platform messaging with anti-spam rate limiting and email alerts."""

from __future__ import annotations

import logging
from collections import defaultdict, deque
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from threading import Lock
from uuid import UUID, uuid4

from fastapi import HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import get_settings
from app.models.grc import InternalMessage, User
from app.schemas.grc import (
    InternalMessageCreate,
    InternalMessageRead,
    MessagesOverviewResponse,
    SessionInfoResponse,
    UserSummary,
)
from app.services.session_service import (
    WAT_TZ,
    _ensure_utc,
    _is_dev_environment,
    _open_db_session,
    _record_audit_log,
    _sanitize_text,
    list_directory_users,
    send_transactional_email,
)

logger = logging.getLogger("remediatehq.messages")

MESSAGE_RATE_LIMIT_MAX = 10
MESSAGE_RATE_LIMIT_WINDOW_SECONDS = 900  # 15 minutes
DUPLICATE_BURST_WINDOW_SECONDS = 60


@dataclass
class _MemMessage:
    id: UUID
    sender_id: UUID
    recipient_id: UUID
    subject: str
    body: str
    is_read: bool
    read_at: datetime | None
    created_at: datetime


class _InMemoryMessageStore:
    def __init__(self) -> None:
        self.lock = Lock()
        self.messages: list[_MemMessage] = []
        self.rate_hits_by_user: dict[UUID, deque[datetime]] = defaultdict(deque)
        self.last_fingerprint_by_user: dict[UUID, tuple[str, datetime]] = {}


_msg_store = _InMemoryMessageStore()


def _sanitize_multiline_body(raw: str) -> str:
    cleaned = raw.replace("\r\n", "\n").replace("\r", "\n").strip()
    for bad in ("<script", "</script", "<iframe", "<object", "javascript:"):
        cleaned = cleaned.replace(bad, "").replace(bad.upper(), "")
    cleaned = cleaned.replace("<", "&lt;").replace(">", "&gt;")
    if len(cleaned) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Message body must be at least 2 characters.",
        )
    return cleaned[:4000]


def _allowed_recipients_for(caller: SessionInfoResponse) -> list[UserSummary]:
    """Anti-spam scoping: standard USERs message Admins/Super-Admins; GRC staff message any colleague."""
    all_users = list_directory_users()
    if caller.user.role == "USER":
        return [
            u
            for u in all_users
            if u.id != caller.user.id and u.role in ("ADMIN", "SUPER_ADMIN")
        ]
    return [u for u in all_users if u.id != caller.user.id]


def _enforce_anti_spam(sender_id: UUID, recipient_id: UUID, subject: str, body: str) -> None:
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(seconds=MESSAGE_RATE_LIMIT_WINDOW_SECONDS)
    fingerprint = f"{recipient_id}:{subject.lower()}:{body.lower()[:200]}"

    with _msg_store.lock:
        hits = _msg_store.rate_hits_by_user[sender_id]
        while hits and hits[0] < cutoff:
            hits.popleft()
        if len(hits) >= MESSAGE_RATE_LIMIT_MAX:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=(
                    f"Message rate limit reached (max {MESSAGE_RATE_LIMIT_MAX} messages per 15 minutes). "
                    "Please wait before sending more messages."
                ),
            )
        last_fp = _msg_store.last_fingerprint_by_user.get(sender_id)
        if (
            last_fp is not None
            and last_fp[0] == fingerprint
            and (now - last_fp[1]).total_seconds() < DUPLICATE_BURST_WINDOW_SECONDS
        ):
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Duplicate message blocked by anti-spam protection. Wait 60 seconds before resending.",
            )
        hits.append(now)
        _msg_store.last_fingerprint_by_user[sender_id] = (fingerprint, now)


def _serialize_message(
    row: InternalMessage | _MemMessage,
    users_by_id: dict[UUID, UserSummary],
) -> InternalMessageRead:
    sender = users_by_id.get(row.sender_id)
    recipient = users_by_id.get(row.recipient_id)
    return InternalMessageRead(
        id=row.id,
        sender_id=row.sender_id,
        sender_name=sender.full_name if sender else "Platform User",
        sender_email=sender.email if sender else "user@remediatehq.tech",
        sender_role=sender.role if sender else "USER",
        recipient_id=row.recipient_id,
        recipient_name=recipient.full_name if recipient else "Platform User",
        recipient_email=recipient.email if recipient else "user@remediatehq.tech",
        recipient_role=recipient.role if recipient else "USER",
        subject=row.subject,
        body=row.body,
        is_read=bool(row.is_read),
        read_at=_ensure_utc(row.read_at) if row.read_at else None,
        created_at=_ensure_utc(row.created_at),
    )


def get_messages_overview(caller: SessionInfoResponse) -> MessagesOverviewResponse:
    """Return inbox, sent messages, unread count, and anti-spam allowed recipients."""
    settings = get_settings()
    users_by_id = {u.id: u for u in list_directory_users()}
    allowed_recipients = _allowed_recipients_for(caller)
    inbox: list[InternalMessageRead] = []
    sent: list[InternalMessageRead] = []

    db = _open_db_session(settings)
    if db is not None:
        try:
            rows = db.execute(
                select(InternalMessage)
                .where(
                    or_(
                        InternalMessage.recipient_id == caller.user.id,
                        InternalMessage.sender_id == caller.user.id,
                    )
                )
                .order_by(InternalMessage.created_at.desc())
                .limit(200)
            ).scalars().all()
            for r in rows:
                item = _serialize_message(r, users_by_id)
                if r.recipient_id == caller.user.id:
                    inbox.append(item)
                if r.sender_id == caller.user.id:
                    sent.append(item)
            return MessagesOverviewResponse(
                inbox=inbox,
                sent=sent,
                unread_count=sum(1 for m in inbox if not m.is_read),
                allowed_recipients=allowed_recipients,
            )
        except SQLAlchemyError as exc:
            if not _is_dev_environment(settings):
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Unable to load messages.",
                ) from exc
        finally:
            db.close()

    with _msg_store.lock:
        ordered = sorted(_msg_store.messages, key=lambda m: m.created_at, reverse=True)
        for m in ordered:
            if m.recipient_id == caller.user.id:
                inbox.append(_serialize_message(m, users_by_id))
            if m.sender_id == caller.user.id:
                sent.append(_serialize_message(m, users_by_id))

    return MessagesOverviewResponse(
        inbox=inbox,
        sent=sent,
        unread_count=sum(1 for m in inbox if not m.is_read),
        allowed_recipients=allowed_recipients,
    )


async def send_internal_message(
    caller: SessionInfoResponse,
    payload: InternalMessageCreate,
) -> InternalMessageRead:
    """Send a rate-limited, sanitized internal message and notify recipient via Resend/SMTP."""
    all_users = list_directory_users()
    users_by_id = {u.id: u for u in all_users}
    allowed_list = _allowed_recipients_for(caller)
    allowed = {u.id: u for u in allowed_list}

    recipient: UserSummary | None = None
    if payload.recipient_id is not None:
        if payload.recipient_id == caller.user.id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="You cannot send a message to yourself.",
            )
        recipient = allowed.get(payload.recipient_id)
        if recipient is None:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Recipient not permitted for your account role (anti-spam policy).",
            )
    elif payload.recipient_query and payload.recipient_query.strip():
        needle = payload.recipient_query.strip().lower()
        # Check allowed contacts first by exact email or exact name
        recipient = next(
            (
                u
                for u in allowed_list
                if u.email.lower() == needle or u.full_name.strip().lower() == needle
            ),
            None,
        )
        if recipient is None:
            # Check if the user exists outside allowed scope or is self
            matched_any = next(
                (
                    u
                    for u in all_users
                    if u.email.lower() == needle or u.full_name.strip().lower() == needle
                ),
                None,
            )
            if matched_any is not None and matched_any.id == caller.user.id:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="You cannot send a message to yourself.",
                )
            if matched_any is not None:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Recipient not permitted for your account role (anti-spam policy).",
                )
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"No matching recipient found for '{payload.recipient_query.strip()}'.",
            )
    else:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please select a recipient or enter a valid name or email address.",
        )

    clean_subject = _sanitize_text(payload.subject, max_len=160)
    if len(clean_subject) < 3:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Subject must be at least 3 characters.",
        )
    clean_body = _sanitize_multiline_body(payload.body)
    _enforce_anti_spam(caller.user.id, recipient.id, clean_subject, clean_body)

    settings = get_settings()
    now = datetime.now(timezone.utc)
    msg_id = uuid4()
    serialized: InternalMessageRead | None = None

    db = _open_db_session(settings)
    if db is not None:
        try:
            row = InternalMessage(
                id=msg_id,
                sender_id=caller.user.id,
                recipient_id=recipient.id,
                subject=clean_subject,
                body=clean_body,
                is_read=False,
                read_at=None,
                created_at=now,
            )
            db.add(row)
            db.commit()
            _record_audit_log(
                db=db,
                actor_id=caller.user.id,
                actor_role=caller.user.role,
                action="INTERNAL_MESSAGE_SENT",
                target_type="internal_message",
                target_id=str(msg_id)[:40],
                summary=f"Sent internal message to {recipient.email} ({recipient.role}).",
            )
            serialized = _serialize_message(row, users_by_id)
        except SQLAlchemyError as exc:
            db.rollback()
            if not _is_dev_environment(settings):
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Failed to send message.",
                ) from exc
        finally:
            db.close()

    if serialized is None:
        mem_row = _MemMessage(
            id=msg_id,
            sender_id=caller.user.id,
            recipient_id=recipient.id,
            subject=clean_subject,
            body=clean_body,
            is_read=False,
            read_at=None,
            created_at=now,
        )
        with _msg_store.lock:
            _msg_store.messages.append(mem_row)
        _record_audit_log(
            db=None,
            actor_id=caller.user.id,
            actor_role=caller.user.role,
            action="INTERNAL_MESSAGE_SENT",
            target_type="internal_message",
            target_id=str(msg_id)[:40],
            summary=f"Sent internal message to {recipient.email} ({recipient.role}).",
        )
        serialized = _serialize_message(mem_row, users_by_id)

    # Dispatch instant email notification via Resend/SMTP
    wat_stamp = now.astimezone(WAT_TZ).strftime("%Y-%m-%d %H:%M WAT")
    app_url = (settings.NEXT_PUBLIC_APP_URL or "https://remediatehq.tech").rstrip("/")
    email_subject = f"RemediateHQ Message from {caller.user.full_name}: {clean_subject}"
    email_body = (
        f"Hello {recipient.full_name},\n\n"
        f"You received a new secure internal message on RemediateHQ.\n"
        f"- From: {caller.user.full_name} ({caller.user.email} · {caller.user.role})\n"
        f"- Subject: {clean_subject}\n"
        f"- Time: {wat_stamp}\n\n"
        f"Sign in to read and reply securely:\n{app_url}/messages\n"
    )
    try:
        await send_transactional_email([recipient.email], email_subject, email_body, settings=settings)
    except Exception as exc:  # pragma: no cover - never block in-app delivery on external email error
        logger.warning("Message notification email failed safely: %s", exc)

    return serialized


def mark_internal_message_read(
    caller: SessionInfoResponse,
    message_id: UUID,
) -> InternalMessageRead:
    """Mark an inbox message as read (403 Forbidden if caller is not the recipient)."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    users_by_id = {u.id: u for u in list_directory_users()}

    db = _open_db_session(settings)
    if db is not None:
        try:
            row = db.get(InternalMessage, message_id)
            if row is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Message not found.")
            if row.recipient_id != caller.user.id:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Only the recipient can mark this message as read.",
                )
            if not row.is_read:
                row.is_read = True
                row.read_at = now
                db.commit()
            return _serialize_message(row, users_by_id)
        except HTTPException:
            raise
        except SQLAlchemyError as exc:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Failed to update message status.",
            ) from exc
        finally:
            db.close()

    with _msg_store.lock:
        target = next((m for m in _msg_store.messages if m.id == message_id), None)
        if target is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Message not found.")
        if target.recipient_id != caller.user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the recipient can mark this message as read.",
            )
        if not target.is_read:
            target.is_read = True
            target.read_at = now
        return _serialize_message(target, users_by_id)
