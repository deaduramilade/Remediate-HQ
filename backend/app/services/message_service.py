"""Authenticated internal platform messaging with anti-spam rate limiting and email alerts."""

from __future__ import annotations

import logging
from collections import defaultdict, deque
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from threading import Lock
from uuid import NAMESPACE_DNS, UUID, uuid4, uuid5

from fastapi import HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import get_settings
from app.models.grc import InternalMessage, User, UserContactAlias
from app.schemas.grc import (
    ContactAliasCreate,
    ContactAliasOverviewResponse,
    ContactAliasRead,
    InternalMessageCreate,
    InternalMessageRead,
    MessageRecipientGroup,
    MessagesOverviewResponse,
    SessionInfoResponse,
    SuggestedAliasMatch,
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


@dataclass
class _MemAlias:
    id: UUID
    primary_user_id: UUID
    alias_email: str
    alias_label: str | None
    linked_by_id: UUID | None
    created_at: datetime


class _InMemoryMessageStore:
    def __init__(self) -> None:
        self.lock = Lock()
        self.messages: list[_MemMessage] = []
        self.aliases: list[_MemAlias] = []
        self.rate_hits_by_user: dict[UUID, deque[datetime]] = defaultdict(deque)
        self.last_fingerprint_by_user: dict[UUID, tuple[str, datetime]] = {}


_msg_store = _InMemoryMessageStore()

FICTITIOUS_ALIAS_DOMAIN = "@paybridge.ng"

TEAM_GROUP_DEFS: dict[str, dict[str, object]] = {
    "team:compliance": {
        "name": "Compliance Team",
        "short_tag": "[Compliance Team]",
        "badge": "COMPLIANCE TEAM",
        "description": "Notifies the main Compliance & Assurance team (Super-Admins, Admins, Reviewers & Control Owners) immediately.",
        "roles": ("SUPER_ADMIN", "ADMIN", "EVIDENCE_REVIEWER", "CONTROL_OWNER"),
        "aliases": ("team:compliance", "compliance team", "compliance"),
    },
    "team:complaints": {
        "name": "Complaints & Escalations Team",
        "short_tag": "[Complaints Team]",
        "badge": "ADMIN ESCALATION",
        "description": "Direct escalation channel to Platform Admins & Super-Admins for complaints, disputes, or urgent issues.",
        "roles": ("SUPER_ADMIN", "ADMIN"),
        "aliases": ("team:complaints", "complaints team", "complaints & escalations team", "complaints"),
    },
    "team:enquiries": {
        "name": "Enquiries Team",
        "short_tag": "[Enquiries Team]",
        "badge": "GENERAL ENQUIRIES",
        "description": "General platform, account, onboarding, and compliance support enquiries routed to the support & governance team.",
        "roles": ("SUPER_ADMIN", "ADMIN", "CONTROL_OWNER"),
        "aliases": ("team:enquiries", "enquiries team", "enquiries", "inquiries", "inquiries team"),
    },
}


def _match_team_group_key(raw: str | None) -> str | None:
    if not raw or not raw.strip():
        return None
    needle = raw.strip().lower()
    for group_id, spec in TEAM_GROUP_DEFS.items():
        if needle == group_id or needle in spec["aliases"]:  # type: ignore[operator]
            return group_id
    return None


def _resolve_team_members(
    group_id: str,
    caller: SessionInfoResponse,
    all_users: list[UserSummary],
    alias_to_primary: dict[str, UUID],
) -> list[UserSummary]:
    """Resolve active, alias-deduplicated members for a named team group (excluding sender)."""
    spec = TEAM_GROUP_DEFS.get(group_id)
    if spec is None:
        return []
    allowed_roles: tuple[str, ...] = spec["roles"]  # type: ignore[assignment]
    users_by_id = {u.id: u for u in all_users}

    # Prefer real-email primary accounts first so alias deduplication keeps real accounts cleanly
    ordered_users = sorted(
        all_users,
        key=lambda u: (
            u.email.strip().lower().endswith(FICTITIOUS_ALIAS_DOMAIN),
            0 if u.role == "SUPER_ADMIN" else (1 if u.role == "ADMIN" else 2),
            u.full_name.lower(),
        ),
    )
    deduped: list[UserSummary] = []
    seen_ids: set[UUID] = set()
    for u in ordered_users:
        if u.role not in allowed_roles:
            continue
        email_lower = u.email.strip().lower()
        target_id = alias_to_primary.get(email_lower, u.id)
        target = users_by_id.get(target_id, u)
        if target.id == caller.user.id or target.id in seen_ids:
            continue
        seen_ids.add(target.id)
        deduped.append(target)
    return deduped


def _build_recipient_groups_for(
    caller: SessionInfoResponse,
    all_users: list[UserSummary],
    alias_to_primary: dict[str, UUID],
) -> list[MessageRecipientGroup]:
    groups: list[MessageRecipientGroup] = []
    hide_individual_names = caller.user.role == "USER"
    for group_id, spec in TEAM_GROUP_DEFS.items():
        members = _resolve_team_members(group_id, caller, all_users, alias_to_primary)
        if not members:
            continue
        groups.append(
            MessageRecipientGroup(
                id=group_id,
                name=str(spec["name"]),
                description=str(spec["description"]),
                badge=str(spec["badge"]),
                member_count=len(members),
                member_names=[] if hide_individual_names else [m.full_name for m in members],
            )
        )
    return groups


def _load_explicit_aliases() -> list[tuple[UUID, UUID, str, str | None, datetime]]:
    """Return (id, primary_user_id, alias_email_lower, alias_label, created_at) from DB or memory."""
    settings = get_settings()
    db = _open_db_session(settings)
    if db is not None:
        try:
            rows = db.execute(
                select(UserContactAlias).order_by(UserContactAlias.created_at.desc())
            ).scalars().all()
            return [
                (r.id, r.primary_user_id, r.alias_email.strip().lower(), r.alias_label, _ensure_utc(r.created_at))
                for r in rows
            ]
        except SQLAlchemyError:
            pass
        finally:
            db.close()

    with _msg_store.lock:
        return [
            (a.id, a.primary_user_id, a.alias_email.strip().lower(), a.alias_label, _ensure_utc(a.created_at))
            for a in sorted(_msg_store.aliases, key=lambda x: x.created_at, reverse=True)
        ]


def _find_unique_real_user_by_name(
    full_name: str,
    all_users: list[UserSummary],
) -> UserSummary | None:
    """If a @paybridge.ng persona's exact name matches exactly one real-email account, return it."""
    norm = full_name.strip().lower()
    if not norm:
        return None
    matches = [
        u
        for u in all_users
        if u.full_name.strip().lower() == norm
        and not u.email.strip().lower().endswith(FICTITIOUS_ALIAS_DOMAIN)
    ]
    return matches[0] if len(matches) == 1 else None


def _build_alias_lookup(
    all_users: list[UserSummary],
) -> tuple[dict[str, UUID], dict[UUID, list[str]]]:
    """Build alias_email -> primary_user_id and primary_user_id -> [alias_emails]."""
    explicit = _load_explicit_aliases()
    alias_to_primary: dict[str, UUID] = {}
    primary_to_aliases: dict[UUID, list[str]] = defaultdict(list)

    for _aid, primary_id, alias_email, _label, _created in explicit:
        alias_to_primary[alias_email] = primary_id
        if alias_email not in primary_to_aliases[primary_id]:
            primary_to_aliases[primary_id].append(alias_email)

    # Automatic safe name-matched relay for fictitious @paybridge.ng contacts
    for u in all_users:
        email_lower = u.email.strip().lower()
        if email_lower.endswith(FICTITIOUS_ALIAS_DOMAIN) and email_lower not in alias_to_primary:
            real_holder = _find_unique_real_user_by_name(u.full_name, all_users)
            if real_holder is not None and real_holder.id != u.id:
                alias_to_primary[email_lower] = real_holder.id
                if email_lower not in primary_to_aliases[real_holder.id]:
                    primary_to_aliases[real_holder.id].append(email_lower)

    return alias_to_primary, primary_to_aliases


def get_user_alias_emails(user_id: UUID) -> set[str]:
    """Return all linked alias emails (explicit or auto-matched) for a user."""
    all_users = list_directory_users()
    _, primary_to_aliases = _build_alias_lookup(all_users)
    return {email.strip().lower() for email in primary_to_aliases.get(user_id, [])}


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
    """Anti-spam & privacy scoping: standard USERs message Team Channels only (no individual emails exposed); Admins & GRC staff can message individual colleagues/admins."""
    if caller.user.role == "USER":
        return []
    all_users = list_directory_users()
    _alias_to_primary, primary_to_aliases = _build_alias_lookup(all_users)
    enriched: list[UserSummary] = []
    for u in all_users:
        if u.id == caller.user.id:
            continue
        enriched.append(u.model_copy(update={"aliases": primary_to_aliases.get(u.id, [])}))
    return enriched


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
    all_users = list_directory_users()
    users_by_id = {u.id: u for u in all_users}
    alias_to_primary, _primary_to_aliases = _build_alias_lookup(all_users)
    allowed_recipients = _allowed_recipients_for(caller)
    recipient_groups = _build_recipient_groups_for(caller, all_users, alias_to_primary)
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
                recipient_groups=recipient_groups,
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
        recipient_groups=recipient_groups,
    )


async def send_internal_message(
    caller: SessionInfoResponse,
    payload: InternalMessageCreate,
) -> InternalMessageRead:
    """Send a rate-limited, sanitized internal message (1-to-1 or team broadcast) with email alerts."""
    all_users = list_directory_users()
    users_by_id = {u.id: u for u in all_users}
    alias_to_primary, _primary_to_aliases = _build_alias_lookup(all_users)

    # Check if addressed to a named Team Group (e.g. Compliance Team or Complaints & Escalations Team)
    group_key = _match_team_group_key(payload.recipient_group) or (
        _match_team_group_key(payload.recipient_query) if payload.recipient_id is None else None
    )
    if payload.recipient_group and group_key is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Unknown team recipient '{payload.recipient_group}'.",
        )

    if group_key is not None:
        spec = TEAM_GROUP_DEFS[group_key]
        group_name = str(spec["name"])
        short_tag = str(spec["short_tag"])
        targets = _resolve_team_members(group_key, caller, all_users, alias_to_primary)
        if not targets:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"No active recipients available in {group_name}.",
            )

        clean_subject = _sanitize_text(payload.subject, max_len=140)
        if len(clean_subject) < 3:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Subject must be at least 3 characters.",
            )
        tagged_subject = (
            clean_subject
            if clean_subject.lower().startswith(short_tag.lower())
            else f"{short_tag} {clean_subject}"[:160]
        )
        clean_body = _sanitize_multiline_body(payload.body)
        group_uuid = uuid5(NAMESPACE_DNS, f"remediatehq:{group_key}")
        _enforce_anti_spam(caller.user.id, group_uuid, tagged_subject, clean_body)

        settings = get_settings()
        now = datetime.now(timezone.utc)
        first_serialized: InternalMessageRead | None = None
        persisted_in_db = False

        db = _open_db_session(settings)
        if db is not None:
            try:
                created_rows: list[InternalMessage] = []
                for target in targets:
                    row = InternalMessage(
                        id=uuid4(),
                        sender_id=caller.user.id,
                        recipient_id=target.id,
                        subject=tagged_subject,
                        body=clean_body,
                        is_read=False,
                        read_at=None,
                        created_at=now,
                    )
                    db.add(row)
                    created_rows.append(row)
                db.commit()
                persisted_in_db = True
                _record_audit_log(
                    db=db,
                    actor_id=caller.user.id,
                    actor_role=caller.user.role,
                    action="INTERNAL_MESSAGE_GROUP_SENT",
                    target_type="internal_message_group",
                    target_id=group_key[:40],
                    summary=(
                        f"Sent internal message to {group_name} ({len(targets)} recipients)."
                    ),
                )
                first_serialized = _serialize_message(created_rows[0], users_by_id)
            except SQLAlchemyError as exc:
                db.rollback()
                if not _is_dev_environment(settings):
                    raise HTTPException(
                        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                        detail=f"Failed to send message to {group_name}.",
                    ) from exc
            finally:
                db.close()

        if not persisted_in_db:
            mem_rows: list[_MemMessage] = []
            with _msg_store.lock:
                for target in targets:
                    mem_row = _MemMessage(
                        id=uuid4(),
                        sender_id=caller.user.id,
                        recipient_id=target.id,
                        subject=tagged_subject,
                        body=clean_body,
                        is_read=False,
                        read_at=None,
                        created_at=now,
                    )
                    _msg_store.messages.append(mem_row)
                    mem_rows.append(mem_row)
            _record_audit_log(
                db=None,
                actor_id=caller.user.id,
                actor_role=caller.user.role,
                action="INTERNAL_MESSAGE_GROUP_SENT",
                target_type="internal_message_group",
                target_id=group_key[:40],
                summary=(
                    f"Sent internal message to {group_name} ({len(targets)} recipients)."
                ),
            )
            first_serialized = _serialize_message(mem_rows[0], users_by_id)

        assert first_serialized is not None
        first_serialized = first_serialized.model_copy(
            update={
                "recipient_name": group_name,
                "delivered_to_group": group_name,
                "delivered_count": len(targets),
            }
        )

        # Dispatch instant email notification to all team members
        wat_stamp = now.astimezone(WAT_TZ).strftime("%Y-%m-%d %H:%M WAT")
        app_url = (settings.NEXT_PUBLIC_APP_URL or "https://remediatehq.tech").rstrip("/")
        email_subject = f"RemediateHQ {short_tag} from {caller.user.full_name}: {clean_subject}"
        email_body = (
            f"Hello {group_name},\n\n"
            f"A new message was sent to the {group_name} on RemediateHQ.\n"
            f"- From: {caller.user.full_name} ({caller.user.email} · {caller.user.role})\n"
            f"- Channel: {group_name} ({len(targets)} members)\n"
            f"- Subject: {clean_subject}\n"
            f"- Time: {wat_stamp}\n\n"
            f"Sign in to read and reply securely:\n{app_url}/messages\n"
        )
        try:
            await send_transactional_email(
                [t.email for t in targets],
                email_subject,
                email_body,
                settings=settings,
            )
        except Exception as exc:  # pragma: no cover
            logger.warning("Group message email alert failed safely: %s", exc)

        return first_serialized

    allowed_list = _allowed_recipients_for(caller)
    if caller.user.role == "USER":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Standard users must select a team channel (Compliance Team, Complaints & Escalations Team, or Enquiries Team).",
        )
    allowed = {u.id: u for u in allowed_list}

    recipient: UserSummary | None = None
    relayed_from_alias: str | None = None

    if payload.recipient_id is not None:
        raw_target = users_by_id.get(payload.recipient_id)
        resolved_id = payload.recipient_id
        if raw_target is not None:
            raw_email_lower = raw_target.email.strip().lower()
            mapped_primary_id = alias_to_primary.get(raw_email_lower)
            if mapped_primary_id is not None and mapped_primary_id != raw_target.id:
                resolved_id = mapped_primary_id
                relayed_from_alias = raw_target.email
        if resolved_id == caller.user.id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="You cannot send a message to yourself.",
            )
        recipient = allowed.get(resolved_id)
        if recipient is None:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Recipient not permitted for your account role (anti-spam policy).",
            )
    elif payload.recipient_query and payload.recipient_query.strip():
        needle = payload.recipient_query.strip().lower()
        # 1. Check linked/auto-matched aliases first (e.g. fictitious @paybridge.ng -> real account)
        mapped_primary_id = alias_to_primary.get(needle)
        if mapped_primary_id is not None:
            if mapped_primary_id == caller.user.id:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="You cannot send a message to yourself.",
                )
            recipient = allowed.get(mapped_primary_id)
            if recipient is None:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Recipient not permitted for your account role (anti-spam policy).",
                )
            relayed_from_alias = payload.recipient_query.strip().lower()
        else:
            # 2. Match allowed contacts by exact email or exact full name
            direct = next(
                (
                    u
                    for u in allowed_list
                    if u.email.lower() == needle or u.full_name.strip().lower() == needle
                ),
                None,
            )
            if direct is not None:
                mapped_id = alias_to_primary.get(direct.email.strip().lower())
                if mapped_id is not None and mapped_id != direct.id and mapped_id in allowed:
                    recipient = allowed[mapped_id]
                    relayed_from_alias = direct.email
                else:
                    recipient = direct
            else:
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

    if relayed_from_alias:
        serialized = serialized.model_copy(update={"relayed_from_alias": relayed_from_alias})

    # Dispatch instant email notification via Resend/SMTP to the primary real email
    wat_stamp = now.astimezone(WAT_TZ).strftime("%Y-%m-%d %H:%M WAT")
    app_url = (settings.NEXT_PUBLIC_APP_URL or "https://remediatehq.tech").rstrip("/")
    relay_line = (
        f"- Relayed From Alias: {relayed_from_alias} (delivered to your unified RemediateHQ Inbox)\n"
        if relayed_from_alias
        else ""
    )
    email_subject = f"RemediateHQ Message from {caller.user.full_name}: {clean_subject}"
    email_body = (
        f"Hello {recipient.full_name},\n\n"
        f"You received a new secure internal message on RemediateHQ.\n"
        f"- From: {caller.user.full_name} ({caller.user.email} · {caller.user.role})\n"
        f"{relay_line}"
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


def get_contact_aliases_overview() -> ContactAliasOverviewResponse:
    """List explicit contact aliases and auto-detected @paybridge.ng name-matched suggestions."""
    all_users = list_directory_users()
    users_by_id = {u.id: u for u in all_users}
    explicit = _load_explicit_aliases()
    explicit_emails = {row[2] for row in explicit}

    aliases: list[ContactAliasRead] = []
    for aid, primary_id, alias_email, alias_label, created_at in explicit:
        primary = users_by_id.get(primary_id)
        if primary is None:
            continue
        aliases.append(
            ContactAliasRead(
                id=aid,
                primary_user_id=primary_id,
                primary_user_name=primary.full_name,
                primary_user_email=primary.email,
                alias_email=alias_email,
                alias_label=alias_label,
                created_at=created_at,
            )
        )

    suggested: list[SuggestedAliasMatch] = []
    for u in all_users:
        email_lower = u.email.strip().lower()
        if not email_lower.endswith(FICTITIOUS_ALIAS_DOMAIN):
            continue
        if email_lower in explicit_emails:
            continue
        real_holder = _find_unique_real_user_by_name(u.full_name, all_users)
        if real_holder is not None and real_holder.id != u.id:
            suggested.append(
                SuggestedAliasMatch(
                    alias_email=email_lower,
                    persona_name=u.full_name,
                    primary_user_id=real_holder.id,
                    primary_user_name=real_holder.full_name,
                    primary_user_email=real_holder.email,
                )
            )

    return ContactAliasOverviewResponse(aliases=aliases, suggested_matches=suggested)


def create_contact_alias(
    caller: SessionInfoResponse,
    payload: ContactAliasCreate,
) -> ContactAliasRead:
    """Link a fictitious/secondary email alias to a real primary user account."""
    clean_alias = payload.alias_email.strip().lower()
    if "@" not in clean_alias or " " in clean_alias:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Alias must be a valid email address.",
        )

    all_users = list_directory_users()
    users_by_id = {u.id: u for u in all_users}
    primary = users_by_id.get(payload.primary_user_id)
    if primary is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Primary user account not found.",
        )
    if primary.email.strip().lower() == clean_alias:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Alias email cannot be identical to the user's primary email.",
        )

    clean_label = _sanitize_text(payload.alias_label, max_len=120) if payload.alias_label else None
    now = datetime.now(timezone.utc)
    alias_id = uuid4()
    settings = get_settings()

    db = _open_db_session(settings)
    if db is not None:
        try:
            existing = db.execute(
                select(UserContactAlias).where(UserContactAlias.alias_email == clean_alias)
            ).scalar_one_or_none()
            if existing is not None:
                existing.primary_user_id = primary.id
                existing.alias_label = clean_label
                existing.linked_by_id = caller.user.id
                db.commit()
                alias_id = existing.id
                now = _ensure_utc(existing.created_at)
            else:
                db.add(
                    UserContactAlias(
                        id=alias_id,
                        primary_user_id=primary.id,
                        alias_email=clean_alias,
                        alias_label=clean_label,
                        linked_by_id=caller.user.id,
                        created_at=now,
                    )
                )
                db.commit()
            _record_audit_log(
                db=db,
                actor_id=caller.user.id,
                actor_role=caller.user.role,
                action="CONTACT_ALIAS_LINKED",
                target_type="contact_alias",
                target_id=str(alias_id)[:40],
                summary=f"Linked alias {clean_alias} -> {primary.email} ({primary.full_name}).",
            )
            return ContactAliasRead(
                id=alias_id,
                primary_user_id=primary.id,
                primary_user_name=primary.full_name,
                primary_user_email=primary.email,
                alias_email=clean_alias,
                alias_label=clean_label,
                created_at=now,
            )
        except SQLAlchemyError as exc:
            db.rollback()
            if not _is_dev_environment(settings):
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Failed to save contact alias.",
                ) from exc
        finally:
            db.close()

    with _msg_store.lock:
        _msg_store.aliases = [a for a in _msg_store.aliases if a.alias_email != clean_alias]
        _msg_store.aliases.append(
            _MemAlias(
                id=alias_id,
                primary_user_id=primary.id,
                alias_email=clean_alias,
                alias_label=clean_label,
                linked_by_id=caller.user.id,
                created_at=now,
            )
        )
    _record_audit_log(
        db=None,
        actor_id=caller.user.id,
        actor_role=caller.user.role,
        action="CONTACT_ALIAS_LINKED",
        target_type="contact_alias",
        target_id=str(alias_id)[:40],
        summary=f"Linked alias {clean_alias} -> {primary.email} ({primary.full_name}).",
    )
    return ContactAliasRead(
        id=alias_id,
        primary_user_id=primary.id,
        primary_user_name=primary.full_name,
        primary_user_email=primary.email,
        alias_email=clean_alias,
        alias_label=clean_label,
        created_at=now,
    )


def delete_contact_alias(
    caller: SessionInfoResponse,
    alias_id: UUID,
) -> dict[str, str]:
    """Remove a linked contact alias."""
    settings = get_settings()
    db = _open_db_session(settings)
    if db is not None:
        try:
            row = db.get(UserContactAlias, alias_id)
            if row is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Contact alias not found.",
                )
            removed_email = row.alias_email
            db.delete(row)
            db.commit()
            _record_audit_log(
                db=db,
                actor_id=caller.user.id,
                actor_role=caller.user.role,
                action="CONTACT_ALIAS_UNLINKED",
                target_type="contact_alias",
                target_id=str(alias_id)[:40],
                summary=f"Unlinked contact alias {removed_email}.",
            )
            return {"status": "deleted", "alias_email": removed_email}
        except HTTPException:
            raise
        except SQLAlchemyError as exc:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Failed to delete contact alias.",
            ) from exc
        finally:
            db.close()

    with _msg_store.lock:
        found = next((a for a in _msg_store.aliases if a.id == alias_id), None)
        if found is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Contact alias not found.",
            )
        _msg_store.aliases = [a for a in _msg_store.aliases if a.id != alias_id]
        removed_email = found.alias_email
    _record_audit_log(
        db=None,
        actor_id=caller.user.id,
        actor_role=caller.user.role,
        action="CONTACT_ALIAS_UNLINKED",
        target_type="contact_alias",
        target_id=str(alias_id)[:40],
        summary=f"Unlinked contact alias {removed_email}.",
    )
    return {"status": "deleted", "alias_email": removed_email}


def resolve_unified_recipient(
    email_or_id: str | UUID,
    all_users: list[UserSummary] | None = None,
) -> tuple[UserSummary | None, str | None]:
    """Resolve a user ID or email (including @paybridge.ng aliases) to the primary user + optional relayed alias."""
    directory = all_users if all_users is not None else list_directory_users()
    users_by_id = {u.id: u for u in directory}
    alias_to_primary, _ = _build_alias_lookup(directory)

    if isinstance(email_or_id, UUID):
        target = users_by_id.get(email_or_id)
        if target is None:
            return None, None
        mapped_id = alias_to_primary.get(target.email.strip().lower())
        if mapped_id is not None and mapped_id != target.id and mapped_id in users_by_id:
            return users_by_id[mapped_id], target.email
        return target, None

    needle = email_or_id.strip().lower()
    mapped_id = alias_to_primary.get(needle)
    if mapped_id is not None and mapped_id in users_by_id:
        primary = users_by_id[mapped_id]
        relayed = needle if primary.email.strip().lower() != needle else None
        return primary, relayed

    direct = next((u for u in directory if u.email.strip().lower() == needle), None)
    if direct is not None:
        return direct, None
    return None, None


async def dispatch_system_case_notification(
    sender_id: UUID,
    recipient_emails: list[str],
    subject: str,
    body: str,
    attachments: list[tuple[str, bytes, str]] | None = None,
) -> list[str]:
    """Deliver a case/task notification both to each recipient's /messages inbox AND real primary email (with alias relay)."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    all_users = list_directory_users()
    delivered_emails: list[str] = []
    seen_primary_ids: set[UUID] = set()
    clean_subject = _sanitize_text(subject, max_len=160)
    clean_body = body.strip()[:4000]

    for raw_email in recipient_emails:
        if not raw_email or not raw_email.strip():
            continue
        primary, relayed_alias = resolve_unified_recipient(raw_email, all_users)
        if primary is None:
            # Fallback: send external email directly if not in directory
            if raw_email.strip().lower() not in delivered_emails:
                delivered_emails.append(raw_email.strip().lower())
                try:
                    await send_transactional_email([raw_email.strip()], clean_subject, clean_body, settings=settings)
                except Exception as exc:
                    logger.warning("Fallback notification email failed safely: %s", exc)
            continue

        if primary.id in seen_primary_ids:
            continue
        seen_primary_ids.add(primary.id)
        delivered_emails.append(primary.email)

        relay_note = (
            f"\n\n[Unified Contact Relay: addressed to {relayed_alias} -> delivered to {primary.email}]"
            if relayed_alias
            else ""
        )
        full_body = f"{clean_body}{relay_note}"
        msg_id = uuid4()

        persisted = False
        db = _open_db_session(settings)
        if db is not None:
            try:
                db.add(
                    InternalMessage(
                        id=msg_id,
                        sender_id=sender_id,
                        recipient_id=primary.id,
                        subject=clean_subject,
                        body=full_body,
                        is_read=False,
                        read_at=None,
                        created_at=now,
                    )
                )
                db.commit()
                persisted = True
            except SQLAlchemyError:
                db.rollback()
            finally:
                db.close()

        if not persisted:
            with _msg_store.lock:
                _msg_store.messages.append(
                    _MemMessage(
                        id=msg_id,
                        sender_id=sender_id,
                        recipient_id=primary.id,
                        subject=clean_subject,
                        body=full_body,
                        is_read=False,
                        read_at=None,
                        created_at=now,
                    )
                )

        # Send transactional email to the primary user's real email (Outlook/Gmail/etc.)
        app_url = (settings.NEXT_PUBLIC_APP_URL or "https://remediatehq.tech").rstrip("/")
        email_body = (
            f"Hello {primary.full_name},\n\n"
            f"{clean_body}"
            f"{relay_note}\n\n"
            f"Open your RemediateHQ Messages Inbox:\n{app_url}/messages\n"
        )
        try:
            await send_transactional_email(
                [primary.email],
                clean_subject,
                email_body,
                settings=settings,
                attachments=attachments,
            )
        except Exception as exc:
            logger.warning("Case notification email failed safely: %s", exc)

    return delivered_emails
