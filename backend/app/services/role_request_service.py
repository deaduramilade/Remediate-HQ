"""Self-service Role Upgrade / GRC Access Requests with strict privilege, SoD, and session revocation guards."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from threading import Lock
from uuid import UUID, uuid4

from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import get_settings
from app.core.security import PRIVILEGED_ROLES
from app.models.grc import RoleUpgradeRequest, User
from app.schemas.grc import (
    RoleUpgradeDecisionRequest,
    RoleUpgradeRequestCreate,
    RoleUpgradeRequestRead,
    RoleUpgradeStatus,
    SessionInfoResponse,
    UserRole,
    UserSummary,
)
from app.services import message_service
from app.services.session_service import (
    WAT_TZ,
    _ensure_utc,
    _is_dev_environment,
    _memory_store,
    _open_db_session,
    _record_audit_log,
    _sanitize_text,
    list_directory_users,
    revoke_all_user_sessions,
)


@dataclass
class _MemRoleReq:
    id: UUID
    user_id: UUID
    current_role: str
    requested_role: str
    justification: str
    status: RoleUpgradeStatus
    created_at: datetime
    decided_by_id: UUID | None = None
    decision_note: str | None = None
    decided_at: datetime | None = None


class _InMemoryRoleRequestStore:
    def __init__(self) -> None:
        self.lock = Lock()
        self.requests: list[_MemRoleReq] = []


_role_req_store = _InMemoryRoleRequestStore()


def _can_caller_decide(caller: SessionInfoResponse, target_user_id: UUID, requested_role: str) -> bool:
    """Enforce privilege hierarchy, SoD (no self-approval), and restricted-recovery block."""
    if caller.is_restricted_recovery:
        return False
    if caller.user.id == target_user_id:
        return False
    if requested_role in PRIVILEGED_ROLES:
        return caller.user.role == "SUPER_ADMIN"
    return caller.user.role in ("ADMIN", "SUPER_ADMIN")


def _serialize(
    row: RoleUpgradeRequest | _MemRoleReq,
    users_by_id: dict[UUID, UserSummary],
    caller: SessionInfoResponse | None = None,
) -> RoleUpgradeRequestRead:
    requester = users_by_id.get(row.user_id)
    decider = users_by_id.get(row.decided_by_id) if row.decided_by_id else None
    can_decide = (
        row.status == "PENDING"
        and caller is not None
        and _can_caller_decide(caller, row.user_id, row.requested_role)
    )
    return RoleUpgradeRequestRead(
        id=row.id,
        user_id=row.user_id,
        user_name=requester.full_name if requester else "Platform User",
        user_email=requester.email if requester else "user@remediatehq.tech",
        current_role=row.current_role,  # type: ignore[arg-type]
        requested_role=row.requested_role,  # type: ignore[arg-type]
        justification=row.justification,
        status=row.status,  # type: ignore[arg-type]
        decided_by_id=row.decided_by_id,
        decided_by_name=decider.full_name if decider else None,
        decision_note=row.decision_note,
        created_at=_ensure_utc(row.created_at),
        decided_at=_ensure_utc(row.decided_at) if row.decided_at else None,
        can_decide=can_decide,
    )


def list_my_role_requests(caller: SessionInfoResponse) -> list[RoleUpgradeRequestRead]:
    """Return role upgrade requests submitted by caller."""
    settings = get_settings()
    users_by_id = {u.id: u for u in list_directory_users()}
    db = _open_db_session(settings)
    if db is not None:
        try:
            rows = db.execute(
                select(RoleUpgradeRequest)
                .where(RoleUpgradeRequest.user_id == caller.user.id)
                .order_by(RoleUpgradeRequest.created_at.desc())
                .limit(20)
            ).scalars().all()
            return [_serialize(r, users_by_id) for r in rows]
        except SQLAlchemyError:
            pass
        finally:
            db.close()

    with _role_req_store.lock:
        mine = sorted(
            [r for r in _role_req_store.requests if r.user_id == caller.user.id],
            key=lambda x: x.created_at,
            reverse=True,
        )
        return [_serialize(r, users_by_id) for r in mine]


def list_admin_role_requests(caller: SessionInfoResponse) -> list[RoleUpgradeRequestRead]:
    """Return all role upgrade requests with per-row `can_decide` flags."""
    if caller.user.role not in ("ADMIN", "SUPER_ADMIN"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Admins and Super-Admins can view role upgrade requests.",
        )
    settings = get_settings()
    users_by_id = {u.id: u for u in list_directory_users()}
    db = _open_db_session(settings)
    if db is not None:
        try:
            rows = db.execute(
                select(RoleUpgradeRequest)
                .order_by(RoleUpgradeRequest.created_at.desc())
                .limit(100)
            ).scalars().all()
            return [_serialize(r, users_by_id, caller) for r in rows]
        except SQLAlchemyError:
            pass
        finally:
            db.close()

    with _role_req_store.lock:
        ordered = sorted(_role_req_store.requests, key=lambda x: x.created_at, reverse=True)[:100]
        return [_serialize(r, users_by_id, caller) for r in ordered]


async def create_role_upgrade_request(
    caller: SessionInfoResponse,
    payload: RoleUpgradeRequestCreate,
) -> RoleUpgradeRequestRead:
    """Submit a self-service role upgrade request and immediately alert eligible approvers."""
    if caller.user.role == payload.requested_role:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Your account already holds the '{payload.requested_role}' role.",
        )
    if caller.user.role == "SUPER_ADMIN":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Super-Admin accounts already hold maximum platform privileges.",
        )

    clean_reason = _sanitize_text(payload.justification, max_len=600)
    if len(clean_reason) < 8:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please provide a brief justification (at least 8 characters).",
        )

    settings = get_settings()
    now = datetime.now(timezone.utc)
    req_id = uuid4()
    all_users = list_directory_users()
    users_by_id = {u.id: u for u in all_users}
    serialized: RoleUpgradeRequestRead | None = None

    db = _open_db_session(settings)
    if db is not None:
        try:
            existing = db.execute(
                select(RoleUpgradeRequest).where(
                    RoleUpgradeRequest.user_id == caller.user.id,
                    RoleUpgradeRequest.status == "PENDING",
                )
            ).scalar_one_or_none()
            if existing is not None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="You already have a pending access upgrade request awaiting review.",
                )
            row = RoleUpgradeRequest(
                id=req_id,
                user_id=caller.user.id,
                current_role=caller.user.role,
                requested_role=payload.requested_role,
                justification=clean_reason,
                status="PENDING",
                created_at=now,
            )
            db.add(row)
            db.commit()
            _record_audit_log(
                db=db,
                actor_id=caller.user.id,
                actor_role=caller.user.role,
                action="ROLE_UPGRADE_REQUESTED",
                target_type="role_upgrade_request",
                target_id=str(req_id)[:40],
                summary=f"Requested role upgrade {caller.user.role} -> {payload.requested_role}.",
            )
            serialized = _serialize(row, users_by_id)
        except HTTPException:
            raise
        except SQLAlchemyError as exc:
            db.rollback()
            if not _is_dev_environment(settings):
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Failed to submit access upgrade request.",
                ) from exc
        finally:
            db.close()

    if serialized is None:
        with _role_req_store.lock:
            if any(
                r.user_id == caller.user.id and r.status == "PENDING"
                for r in _role_req_store.requests
            ):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="You already have a pending access upgrade request awaiting review.",
                )
            mem_row = _MemRoleReq(
                id=req_id,
                user_id=caller.user.id,
                current_role=caller.user.role,
                requested_role=payload.requested_role,
                justification=clean_reason,
                status="PENDING",
                created_at=now,
            )
            _role_req_store.requests.append(mem_row)
        _record_audit_log(
            db=None,
            actor_id=caller.user.id,
            actor_role=caller.user.role,
            action="ROLE_UPGRADE_REQUESTED",
            target_type="role_upgrade_request",
            target_id=str(req_id)[:40],
            summary=f"Requested role upgrade {caller.user.role} -> {payload.requested_role}.",
        )
        serialized = _serialize(mem_row, users_by_id)

    # Route alert strictly to eligible approvers
    approver_roles = ("SUPER_ADMIN",) if payload.requested_role in PRIVILEGED_ROLES else ("ADMIN", "SUPER_ADMIN")
    approver_emails = [u.email for u in all_users if u.role in approver_roles and u.id != caller.user.id]
    wat_stamp = now.astimezone(WAT_TZ).strftime("%Y-%m-%d %H:%M WAT")
    if approver_emails:
        await message_service.dispatch_system_case_notification(
            caller.user.id,
            approver_emails,
            f"Access Upgrade Request: {caller.user.full_name} -> {payload.requested_role}",
            (
                f"{caller.user.full_name} ({caller.user.email}) requested a role upgrade from "
                f"{caller.user.role} to {payload.requested_role} at {wat_stamp}.\n"
                f"Justification: {clean_reason}\n"
                f"Review and approve or decline inside Admin / Super-Admin Governance."
            ),
        )
    return serialized


def _assert_decidable(
    caller: SessionInfoResponse,
    row: RoleUpgradeRequest | _MemRoleReq | None,
) -> RoleUpgradeRequest | _MemRoleReq:
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Access request not found.")
    if row.status != "PENDING":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Access request is already '{row.status}'.",
        )
    if not _can_caller_decide(caller, row.user_id, row.requested_role):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Insufficient privilege or Segregation of Duties violation for this access request.",
        )
    return row


async def decide_role_upgrade_request(
    caller: SessionInfoResponse,
    request_id: UUID,
    payload: RoleUpgradeDecisionRequest,
) -> RoleUpgradeRequestRead:
    """Approve (promotes user + revokes old sessions) or decline a pending role upgrade request."""
    if payload.decision == "DECLINE" and not (payload.decision_note and payload.decision_note.strip()):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A brief reason is required when declining an access upgrade request.",
        )

    settings = get_settings()
    now = datetime.now(timezone.utc)
    clean_note = _sanitize_text(payload.decision_note, max_len=500) if payload.decision_note else None
    all_users = list_directory_users()
    users_by_id = {u.id: u for u in all_users}
    serialized: RoleUpgradeRequestRead | None = None
    target_user_id: UUID | None = None
    target_email: str | None = None
    new_role: UserRole | None = None

    db = _open_db_session(settings)
    if db is not None:
        try:
            row = _assert_decidable(caller, db.get(RoleUpgradeRequest, request_id))
            row.status = "APPROVED" if payload.decision == "APPROVE" else "DECLINED"
            row.decided_by_id = caller.user.id
            row.decision_note = clean_note
            row.decided_at = now
            target_user_id = row.user_id
            new_role = row.requested_role  # type: ignore[assignment]
            if payload.decision == "APPROVE":
                db.execute(
                    update(User).where(User.id == row.user_id).values(role=row.requested_role)
                )
            db.commit()
            _record_audit_log(
                db=db,
                actor_id=caller.user.id,
                actor_role=caller.user.role,
                action="ROLE_UPGRADE_APPROVED" if payload.decision == "APPROVE" else "ROLE_UPGRADE_DECLINED",
                target_type="role_upgrade_request",
                target_id=str(request_id)[:40],
                summary=f"{row.status} role upgrade {row.current_role} -> {row.requested_role} for user {row.user_id}.",
            )
            target_u = users_by_id.get(row.user_id)
            target_email = target_u.email if target_u else None
            serialized = _serialize(row, users_by_id, caller)
        except HTTPException:
            raise
        except SQLAlchemyError as exc:
            db.rollback()
            if not _is_dev_environment(settings):
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Failed to process access upgrade decision.",
                ) from exc
        finally:
            db.close()

    if serialized is None:
        with _role_req_store.lock:
            target = _assert_decidable(
                caller, next((r for r in _role_req_store.requests if r.id == request_id), None)
            )
            target.status = "APPROVED" if payload.decision == "APPROVE" else "DECLINED"
            target.decided_by_id = caller.user.id
            target.decision_note = clean_note
            target.decided_at = now
            target_user_id = target.user_id
            new_role = target.requested_role  # type: ignore[assignment]
            target_u = users_by_id.get(target.user_id)
            target_email = target_u.email if target_u else None
            serialized = _serialize(target, users_by_id, caller)
        if payload.decision == "APPROVE" and target_user_id is not None and new_role is not None:
            with _memory_store.lock:
                mem_u = _memory_store.users_by_id.get(target_user_id)
                if mem_u is not None:
                    mem_u.role = new_role
        _record_audit_log(
            db=None,
            actor_id=caller.user.id,
            actor_role=caller.user.role,
            action="ROLE_UPGRADE_APPROVED" if payload.decision == "APPROVE" else "ROLE_UPGRADE_DECLINED",
            target_type="role_upgrade_request",
            target_id=str(request_id)[:40],
            summary=f"{serialized.status} role upgrade {serialized.current_role} -> {serialized.requested_role} for user {target_user_id}.",
        )

    # Revoke prior sessions on approval so new role TTL (12h/24h) & permissions take effect cleanly
    if payload.decision == "APPROVE" and target_user_id is not None:
        revoke_all_user_sessions(target_user_id)

    if target_email and new_role is not None:
        if payload.decision == "APPROVE":
            await message_service.dispatch_system_case_notification(
                caller.user.id,
                [target_email],
                f"Access Upgrade Approved: You Are Now {new_role}",
                (
                    f"Your request for the {new_role} role was approved by {caller.user.full_name} ({caller.user.role}).\n"
                    f"For security, your previous login session was refreshed—please sign back in to access your new workspace."
                    + (f"\nNote: {clean_note}" if clean_note else "")
                ),
            )
        else:
            await message_service.dispatch_system_case_notification(
                caller.user.id,
                [target_email],
                f"Update on Your Access Upgrade Request ({new_role})",
                (
                    f"Your request for the {new_role} role was declined by {caller.user.full_name} ({caller.user.role}).\n"
                    f"Reason: {clean_note}"
                ),
            )
    return serialized
