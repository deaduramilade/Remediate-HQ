"""Admin & Super-Admin Command Room: live chat, pinned notes, and automated per-person work tracker."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from threading import Lock
from typing import Literal
from uuid import UUID, uuid4

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import get_settings
from app.models.grc import AdminRoomMessage
from app.schemas.grc import (
    AdminRoomMessageCreate,
    AdminRoomMessageRead,
    AdminRoomMessageType,
    AdminRoomOverviewResponse,
    MemberWorkProgressRead,
    SessionInfoResponse,
    UserSummary,
)
from app.services import grc_service
from app.services.session_service import (
    WAT_TZ,
    _ensure_utc,
    _is_dev_environment,
    _open_db_session,
    _record_audit_log,
    _sanitize_text,
    list_admin_presence_records,
    list_directory_users,
)


@dataclass
class _MemRoomMsg:
    id: UUID
    author_id: UUID
    message_type: AdminRoomMessageType
    content: str
    related_case_id: str | None
    is_pinned: bool
    pinned_by_id: UUID | None
    created_at: datetime


class _InMemoryAdminRoomStore:
    def __init__(self) -> None:
        self.lock = Lock()
        self.messages: list[_MemRoomMsg] = []


_room_store = _InMemoryAdminRoomStore()


def _sanitize_room_content(raw: str) -> str:
    cleaned = raw.replace("\r\n", "\n").replace("\r", "\n").strip()
    for bad in ("<script", "</script", "<iframe", "<object", "javascript:"):
        cleaned = cleaned.replace(bad, "").replace(bad.upper(), "")
    cleaned = cleaned.replace("<", "&lt;").replace(">", "&gt;")
    if len(cleaned) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Note or chat message must be at least 2 characters.",
        )
    return cleaned[:2000]


def _serialize_room_msg(
    row: AdminRoomMessage | _MemRoomMsg,
    users_by_id: dict[UUID, UserSummary],
) -> AdminRoomMessageRead:
    author = users_by_id.get(row.author_id)
    msg_type: AdminRoomMessageType = (
        row.message_type
        if row.message_type in ("CHAT", "TASK_NOTE", "HANDOFF")
        else "CHAT"
    )
    return AdminRoomMessageRead(
        id=row.id,
        author_id=row.author_id,
        author_name=author.full_name if author else "Platform Admin",
        author_email=author.email if author else "admin@remediatehq.tech",
        author_role=author.role if author else "ADMIN",
        message_type=msg_type,
        content=row.content,
        related_case_id=row.related_case_id,
        is_pinned=bool(row.is_pinned),
        created_at=_ensure_utc(row.created_at),
    )


def _compute_automated_work_progress(caller: SessionInfoResponse) -> list[MemberWorkProgressRead]:
    """Automatically compute per-person completion, workload, overdue SLAs, and presence from live GRC data."""
    all_users = list_directory_users()
    evidence_items = grc_service.list_evidence_items()
    findings = grc_service.list_findings()
    presence_overview = list_admin_presence_records(caller, grc_service.list_audit_logs())
    presence_by_uid: dict[UUID, Literal["online", "away", "offline"]] = {
        m.user_id: ("online" if m.status == "online" else "away" if m.status in ("away", "locked") else "offline")
        for m in presence_overview.admins
    }
    today_wat = datetime.now(WAT_TZ).date()

    tracker: list[MemberWorkProgressRead] = []
    for u in all_users:
        if u.role == "USER":
            continue
        user_ev = [e for e in evidence_items if e.owner_id == u.id]
        user_fnd = [f for f in findings if f.owner_id == u.id]

        total_assigned = len(user_ev) + len(user_fnd)
        completed_ev = sum(1 for e in user_ev if e.status == "Accepted")
        completed_fnd = sum(1 for f in user_fnd if f.status == "Closed")
        completed_count = completed_ev + completed_fnd

        open_findings_count = sum(1 for f in user_fnd if f.status != "Closed")
        in_progress_count = max(0, total_assigned - completed_count)

        overdue_ev = sum(
            1
            for e in user_ev
            if e.status not in ("Accepted",) and (e.status == "Expired" or e.due_date < today_wat)
        )
        overdue_fnd = sum(
            1
            for f in user_fnd
            if f.status != "Closed" and f.due_date < today_wat
        )
        overdue_count = overdue_ev + overdue_fnd
        completion_pct = (
            round((completed_count / total_assigned) * 100) if total_assigned > 0 else 100
        )

        latest_task_title: str | None = None
        if user_fnd:
            latest_open = next((f for f in user_fnd if f.status != "Closed"), user_fnd[0])
            latest_task_title = f"{latest_open.id}: {latest_open.title}"
        elif user_ev:
            latest_active = next((e for e in user_ev if e.status != "Accepted"), user_ev[0])
            latest_task_title = f"{latest_active.id}: {latest_active.title}"

        tracker.append(
            MemberWorkProgressRead(
                user_id=u.id,
                full_name=u.full_name,
                email=u.email,
                role=u.role,
                domain_specialty=u.domain_specialty,
                total_assigned=total_assigned,
                completed_count=completed_count,
                in_progress_count=in_progress_count,
                overdue_count=overdue_count,
                open_findings_count=open_findings_count,
                completion_pct=completion_pct,
                presence_status=presence_by_uid.get(u.id, "offline"),
                latest_task_title=latest_task_title,
            )
        )

    # Sort highest workload / overdue first so Admins immediately spot bottlenecks
    tracker.sort(key=lambda m: (-m.overdue_count, -m.in_progress_count, m.full_name.lower()))
    return tracker


def get_admin_room_overview(caller: SessionInfoResponse) -> AdminRoomOverviewResponse:
    """Return pinned notes, recent chat messages, and live automated work progress tracker."""
    settings = get_settings()
    users_by_id = {u.id: u for u in list_directory_users()}
    all_messages: list[AdminRoomMessageRead] = []

    db = _open_db_session(settings)
    if db is not None:
        try:
            rows = db.execute(
                select(AdminRoomMessage)
                .order_by(AdminRoomMessage.created_at.desc())
                .limit(120)
            ).scalars().all()
            all_messages = [_serialize_room_msg(r, users_by_id) for r in rows]
        except SQLAlchemyError as exc:
            if not _is_dev_environment(settings):
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Unable to load Admin Command Room.",
                ) from exc
        finally:
            db.close()

    if not all_messages:
        with _room_store.lock:
            ordered = sorted(_room_store.messages, key=lambda m: m.created_at, reverse=True)[:120]
            all_messages = [_serialize_room_msg(m, users_by_id) for m in ordered]

    pinned_notes = [m for m in all_messages if m.is_pinned]
    # Return chat timeline oldest -> newest for natural reading
    chronological = list(reversed(all_messages))

    return AdminRoomOverviewResponse(
        pinned_notes=pinned_notes,
        messages=chronological,
        work_progress_tracker=_compute_automated_work_progress(caller),
        generated_at=datetime.now(timezone.utc),
    )


def post_admin_room_message(
    caller: SessionInfoResponse,
    payload: AdminRoomMessageCreate,
) -> AdminRoomMessageRead:
    """Post a chat message or pinned operational note in the Admin Command Room."""
    clean_content = _sanitize_room_content(payload.content)
    clean_case = (
        _sanitize_text(payload.related_case_id, max_len=40).upper()
        if payload.related_case_id and payload.related_case_id.strip()
        else None
    )
    settings = get_settings()
    now = datetime.now(timezone.utc)
    msg_id = uuid4()
    users_by_id = {u.id: u for u in list_directory_users()}

    db = _open_db_session(settings)
    if db is not None:
        try:
            row = AdminRoomMessage(
                id=msg_id,
                author_id=caller.user.id,
                message_type=payload.message_type,
                content=clean_content,
                related_case_id=clean_case,
                is_pinned=bool(payload.is_pinned),
                pinned_by_id=caller.user.id if payload.is_pinned else None,
                created_at=now,
            )
            db.add(row)
            db.commit()
            _record_audit_log(
                db=db,
                actor_id=caller.user.id,
                actor_role=caller.user.role,
                action="ADMIN_ROOM_POSTED",
                target_type="admin_room_message",
                target_id=str(msg_id)[:40],
                summary=f"Posted {payload.message_type} in Admin Command Room (pinned={payload.is_pinned}).",
            )
            return _serialize_room_msg(row, users_by_id)
        except SQLAlchemyError as exc:
            db.rollback()
            if not _is_dev_environment(settings):
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Failed to post Admin Command Room message.",
                ) from exc
        finally:
            db.close()

    mem_row = _MemRoomMsg(
        id=msg_id,
        author_id=caller.user.id,
        message_type=payload.message_type,
        content=clean_content,
        related_case_id=clean_case,
        is_pinned=bool(payload.is_pinned),
        pinned_by_id=caller.user.id if payload.is_pinned else None,
        created_at=now,
    )
    with _room_store.lock:
        _room_store.messages.append(mem_row)
    return _serialize_room_msg(mem_row, users_by_id)


def toggle_admin_room_pin(
    caller: SessionInfoResponse,
    message_id: UUID,
) -> AdminRoomMessageRead:
    """Pin or unpin a note in the Admin Command Room."""
    settings = get_settings()
    users_by_id = {u.id: u for u in list_directory_users()}

    db = _open_db_session(settings)
    if db is not None:
        try:
            row = db.get(AdminRoomMessage, message_id)
            if row is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Room message not found.")
            row.is_pinned = not bool(row.is_pinned)
            row.pinned_by_id = caller.user.id if row.is_pinned else None
            db.commit()
            return _serialize_room_msg(row, users_by_id)
        except HTTPException:
            raise
        except SQLAlchemyError as exc:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Failed to update pin state.",
            ) from exc
        finally:
            db.close()

    with _room_store.lock:
        target = next((m for m in _room_store.messages if m.id == message_id), None)
        if target is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Room message not found.")
        target.is_pinned = not target.is_pinned
        target.pinned_by_id = caller.user.id if target.is_pinned else None
        return _serialize_room_msg(target, users_by_id)
