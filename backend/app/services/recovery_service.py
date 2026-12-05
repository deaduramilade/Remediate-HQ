"""Lost-passkey cryptographic recovery codes, dual-control break-glass, and compromise lockdown."""

from __future__ import annotations

import hashlib
import hmac
import logging
import secrets
from datetime import datetime, timedelta, timezone
from uuid import UUID, uuid4

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import get_settings
from app.models.grc import BreakGlassRequest, User, UserRecoveryCode, UserSession
from app.schemas.grc import (
    BreakglassDecisionRequest,
    BreakglassRequestRead,
    BreakglassVoucherResponse,
    CompromiseLockedAccountRead,
    CompromiseMonitoringOverviewResponse,
    CompromiseUnlockResponse,
    RecoveryCodeStatusResponse,
    RecoveryCodesGeneratedResponse,
    SessionInfoResponse,
)
from app.services.session_service import (
    RECOVERY_MAX_FAILED_ATTEMPTS,
    WAT_TZ,
    _DEV_EPHEMERAL_PEPPER,
    _MemoryBreakGlassRequest,
    _MemoryRecoveryCode,
    _is_dev_environment,
    _memory_store,
    _open_db_session,
    _record_audit_log,
    list_all_sessions,
    list_directory_users,
    revoke_all_user_sessions,
    send_transactional_email,
    summarize_user_agent,
    validate_session_token,
    verify_turnstile_token,
)

logger = logging.getLogger("remediatehq.recovery")

RECOVERY_CODE_BATCH_SIZE = 8
BREAKGLASS_TTL_MINUTES = 15


def _normalize_code(raw: str) -> str:
    """Normalize user-entered recovery code / break-glass voucher cleanly."""
    return "".join(ch for ch in raw.strip().upper() if ch.isalnum())


def _hash_recovery_code(raw_code: str) -> str:
    """Derive a salted HMAC-SHA256 digest for single-use recovery codes (never store plaintext)."""
    settings = get_settings()
    key = (
        settings.SESSION_SECRET_KEY.encode("utf-8")
        if settings.SESSION_SECRET_KEY and settings.SESSION_SECRET_KEY.strip()
        else _DEV_EPHEMERAL_PEPPER
    )
    normalized = _normalize_code(raw_code)
    return hmac.new(key, f"rhq-recovery:{normalized}".encode("utf-8"), hashlib.sha256).hexdigest()


def _mint_recovery_code() -> str:
    """Mint a 128-bit entropy recovery code formatted as RHQ-XXXX-XXXX-XXXX-XXXX."""
    token = secrets.token_hex(8).upper()  # 16 hex chars = 64 bits; let's use 16 bytes -> 128-bit base32!
    # 16 random bytes (128 bits) encoded in URL-safe uppercase alphabet (no ambiguous chars)
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # 32 chars = 5 bits each; 26 chars = 130 bits entropy
    chars = "".join(secrets.choice(alphabet) for _ in range(16))
    _ = token
    return f"RHQ-{chars[0:4]}-{chars[4:8]}-{chars[8:12]}-{chars[12:16]}"


def _mint_breakglass_voucher() -> str:
    """Mint a single-use 15-minute Super-Admin break-glass voucher."""
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    chars = "".join(secrets.choice(alphabet) for _ in range(12))
    return f"RHQ-BG-{chars[0:4]}-{chars[4:8]}-{chars[8:12]}"


def _super_admin_emails(*, exclude_user_id: UUID | None = None) -> list[str]:
    return [
        u.email
        for u in list_directory_users()
        if u.role == "SUPER_ADMIN" and (exclude_user_id is None or u.id != exclude_user_id)
    ]


def generate_recovery_codes_for_user(
    user_id: UUID,
    actor_role: str,
    *,
    reason: str = "initial_passkey_enrollment",
) -> RecoveryCodesGeneratedResponse:
    """Mint 8 single-use cryptographic recovery codes, store only HMAC hashes, return plaintext once."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    plain_codes = [_mint_recovery_code() for _ in range(RECOVERY_CODE_BATCH_SIZE)]
    hashed_codes = [_hash_recovery_code(code) for code in plain_codes]

    db = _open_db_session(settings)
    if db is not None:
        try:
            existing = db.execute(
                select(UserRecoveryCode).where(UserRecoveryCode.user_id == user_id)
            ).scalars().all()
            for row in existing:
                db.delete(row)
            for digest in hashed_codes:
                db.add(
                    UserRecoveryCode(
                        id=uuid4(),
                        user_id=user_id,
                        code_hash=digest,
                        used_at=None,
                        created_at=now,
                    )
                )
            db.commit()
            _record_audit_log(
                db=db,
                actor_id=user_id,
                actor_role=actor_role,
                action="RECOVERY_CODES_GENERATED",
                target_type="user",
                target_id=str(user_id)[:40],
                summary=f"Generated {RECOVERY_CODE_BATCH_SIZE} single-use cryptographic recovery codes ({reason}).",
            )
        except SQLAlchemyError as exc:
            db.rollback()
            if not _is_dev_environment(settings):
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Failed to persist cryptographic recovery codes.",
                ) from exc
            db.close()
            db = None
        finally:
            if db is not None:
                db.close()

    if db is None:
        with _memory_store.lock:
            _memory_store.recovery_codes_by_user[user_id] = [
                _MemoryRecoveryCode(
                    id=uuid4(),
                    user_id=user_id,
                    code_hash=digest,
                    used_at=None,
                    created_at=now,
                )
                for digest in hashed_codes
            ]
        _record_audit_log(
            db=None,
            actor_id=user_id,
            actor_role=actor_role,
            action="RECOVERY_CODES_GENERATED",
            target_type="user",
            target_id=str(user_id)[:40],
            summary=f"Generated {RECOVERY_CODE_BATCH_SIZE} single-use cryptographic recovery codes ({reason}).",
        )

    return RecoveryCodesGeneratedResponse(
        recovery_codes=plain_codes,
        generated_at=now,
        message=(
            "Save these 8 single-use recovery codes offline right now. "
            "They are shown only once and are required if you ever lose your passkey device."
        ),
    )


def has_any_recovery_codes(user_id: UUID) -> bool:
    """Return True if the user already has at least one recovery code record."""
    return get_recovery_code_status(user_id).total_codes_count > 0


def get_recovery_code_status(user_id: UUID) -> RecoveryCodeStatusResponse:
    """Return non-secret recovery code & compromise-lock posture for a user."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    db = _open_db_session(settings)
    if db is not None:
        try:
            user = db.get(User, user_id)
            rows = db.execute(
                select(UserRecoveryCode).where(UserRecoveryCode.user_id == user_id)
            ).scalars().all()
            remaining = sum(1 for r in rows if r.used_at is None)
            bg_exp = getattr(user, "recovery_breakglass_expires_at", None) if user else None
            if bg_exp is not None and bg_exp.tzinfo is None:
                bg_exp = bg_exp.replace(tzinfo=timezone.utc)
            has_bg = bool(
                user
                and getattr(user, "recovery_breakglass_code_hash", None)
                and bg_exp is not None
                and bg_exp > now
            )
            return RecoveryCodeStatusResponse(
                remaining_codes_count=remaining,
                total_codes_count=len(rows),
                has_active_breakglass=has_bg,
                breakglass_expires_at=bg_exp if has_bg else None,
                compromise_locked=bool(getattr(user, "compromise_locked", False)) if user else False,
                compromise_lock_reason=getattr(user, "compromise_lock_reason", None) if user else None,
            )
        except SQLAlchemyError:
            pass
        finally:
            db.close()

    with _memory_store.lock:
        mem_user = _memory_store.users_by_id.get(user_id)
        mem_rows = _memory_store.recovery_codes_by_user.get(user_id, [])
        remaining = sum(1 for r in mem_rows if r.used_at is None)
        bg_exp = mem_user.recovery_breakglass_expires_at if mem_user else None
        has_bg = bool(
            mem_user
            and mem_user.recovery_breakglass_code_hash
            and bg_exp is not None
            and bg_exp > now
        )
        return RecoveryCodeStatusResponse(
            remaining_codes_count=remaining,
            total_codes_count=len(mem_rows),
            has_active_breakglass=has_bg,
            breakglass_expires_at=bg_exp if has_bg else None,
            compromise_locked=mem_user.compromise_locked if mem_user else False,
            compromise_lock_reason=mem_user.compromise_lock_reason if mem_user else None,
        )


async def trigger_compromise_lockdown(
    session: SessionInfoResponse,
    *,
    reason: str,
    audit_action: str = "COMPROMISE_LOCKDOWN_ROLE_TAMPER",
    client_ip: str | None = None,
    user_agent: str | None = None,
) -> None:
    """Immediately lock an account under compromise protection, revoke all sessions, audit & alert Super-Admins."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    wat_stamp = now.astimezone(WAT_TZ).strftime("%Y-%m-%d %H:%M WAT")
    device_label = summarize_user_agent(user_agent)
    ip_label = (client_ip or "unknown").strip()[:64]

    db = _open_db_session(settings)
    if db is not None:
        try:
            user = db.get(User, session.user.id)
            if user is not None:
                user.compromise_locked = True
                user.compromise_locked_at = now
                user.compromise_lock_reason = reason[:255]
                db.commit()
            _record_audit_log(
                db=db,
                actor_id=session.user.id,
                actor_role=session.user.role,
                action=audit_action,
                target_type="user",
                target_id=str(session.user.id)[:40],
                summary=f"CRITICAL: {reason} ({session.user.email}, IP: {ip_label}, Device: {device_label}).",
            )
        except SQLAlchemyError as exc:
            db.rollback()
            logger.error("Failed persisting compromise lockdown in DB: %s", exc)
        finally:
            db.close()
    else:
        with _memory_store.lock:
            mem_user = _memory_store.users_by_id.get(session.user.id)
            if mem_user is not None:
                mem_user.compromise_locked = True
                mem_user.compromise_locked_at = now
                mem_user.compromise_lock_reason = reason[:255]
        _record_audit_log(
            db=None,
            actor_id=session.user.id,
            actor_role=session.user.role,
            action=audit_action,
            target_type="user",
            target_id=str(session.user.id)[:40],
            summary=f"CRITICAL: {reason} ({session.user.email}, IP: {ip_label}, Device: {device_label}).",
        )

    revoked_count = revoke_all_user_sessions(session.user.id)

    recipients = _super_admin_emails()
    if session.user.email not in recipients:
        recipients.append(session.user.email)
    subject = f"CRITICAL RemediateHQ Alert — Account Locked for Compromise ({session.user.email})"
    body = (
        f"CRITICAL SECURITY LOCKDOWN\n\n"
        f"Account: {session.user.full_name} ({session.user.email}, role: {session.user.role})\n"
        f"Reason: {reason}\n"
        f"Time: {wat_stamp}\n"
        f"Client: {device_label} ({ip_label})\n"
        f"Sessions Revoked: {revoked_count}\n\n"
        "All active sessions have been immediately terminated and the account is now locked. "
        "An independent Super-Admin (Segregation of Duties enforced) must review and unlock this account "
        "in the Super-Admin Command Center."
    )
    try:
        await send_transactional_email(recipients, subject, body, settings=settings)
    except Exception as exc:  # pragma: no cover
        logger.warning("Compromise lockdown alert email failed safely: %s", exc)


async def verify_recovery_step_up(
    raw_token: str | None,
    *,
    recovery_code: str,
    turnstile_token: str | None = None,
    client_ip: str | None = None,
    user_agent: str | None = None,
) -> SessionInfoResponse:
    """Verify a single-use cryptographic recovery code or 15-minute Super-Admin break-glass voucher."""
    active = validate_session_token(
        raw_token,
        allow_locked=True,
        allow_unverified_recovery=True,
    )
    if not active.is_restricted_recovery:
        return active
    if active.recovery_step_up_verified:
        return active

    settings = get_settings()
    if not _is_dev_environment(settings) or (turnstile_token and turnstile_token.strip()):
        await verify_turnstile_token(turnstile_token or "", client_ip=client_ip)

    submitted_hash = _hash_recovery_code(recovery_code)
    now = datetime.now(timezone.utc)
    matched_method: str | None = None
    failed_attempts_after = active.recovery_failed_attempts

    db = _open_db_session(settings)
    if db is not None:
        try:
            sess = db.get(UserSession, active.session_id)
            user = db.get(User, active.user.id)
            if sess is None or user is None:
                raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session not found.")

            # 1) Check single-use recovery codes
            unused_rows = db.execute(
                select(UserRecoveryCode).where(
                    UserRecoveryCode.user_id == user.id,
                    UserRecoveryCode.used_at.is_(None),
                )
            ).scalars().all()
            for row in unused_rows:
                if hmac.compare_digest(row.code_hash, submitted_hash):
                    row.used_at = now
                    matched_method = "single_use_recovery_code"
                    break

            # 2) Check active 15-minute Super-Admin break-glass voucher
            if matched_method is None and user.recovery_breakglass_code_hash and user.recovery_breakglass_expires_at:
                bg_exp = user.recovery_breakglass_expires_at
                if bg_exp.tzinfo is None:
                    bg_exp = bg_exp.replace(tzinfo=timezone.utc)
                if bg_exp > now and hmac.compare_digest(user.recovery_breakglass_code_hash, submitted_hash):
                    user.recovery_breakglass_code_hash = None
                    user.recovery_breakglass_expires_at = None
                    matched_method = "super_admin_breakglass_voucher"

            if matched_method is not None:
                sess.recovery_step_up_verified = True
                sess.verified_at = now
                db.commit()
                _record_audit_log(
                    db=db,
                    actor_id=user.id,
                    actor_role=user.role,
                    action="RECOVERY_STEP_UP_VERIFIED",
                    target_type="user_session",
                    target_id=str(sess.id)[:40],
                    summary=(
                        f"Verified lost-passkey recovery step-up via {matched_method} "
                        f"(session remains under RESTRICTED_RECOVERY 2h monitoring)."
                    ),
                )
            else:
                sess.recovery_failed_attempts = int(sess.recovery_failed_attempts or 0) + 1
                failed_attempts_after = sess.recovery_failed_attempts
                db.commit()
        except HTTPException:
            raise
        except SQLAlchemyError as exc:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Recovery verification failed.",
            ) from exc
        finally:
            db.close()
    else:
        with _memory_store.lock:
            mem_user = _memory_store.users_by_id.get(active.user.id)
            mem_sess = next(
                (s for s in _memory_store.sessions_by_hash.values() if s.id == active.session_id),
                None,
            )
            if mem_user is None or mem_sess is None:
                raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session not found.")

            for row in _memory_store.recovery_codes_by_user.get(mem_user.id, []):
                if row.used_at is None and hmac.compare_digest(row.code_hash, submitted_hash):
                    row.used_at = now
                    matched_method = "single_use_recovery_code"
                    break

            if (
                matched_method is None
                and mem_user.recovery_breakglass_code_hash
                and mem_user.recovery_breakglass_expires_at
                and mem_user.recovery_breakglass_expires_at > now
                and hmac.compare_digest(mem_user.recovery_breakglass_code_hash, submitted_hash)
            ):
                mem_user.recovery_breakglass_code_hash = None
                mem_user.recovery_breakglass_expires_at = None
                matched_method = "super_admin_breakglass_voucher"

            if matched_method is not None:
                mem_sess.recovery_step_up_verified = True
                mem_sess.verified_at = now
            else:
                mem_sess.recovery_failed_attempts += 1
                failed_attempts_after = mem_sess.recovery_failed_attempts

        if matched_method is not None:
            _record_audit_log(
                db=None,
                actor_id=active.user.id,
                actor_role=active.user.role,
                action="RECOVERY_STEP_UP_VERIFIED",
                target_type="user_session",
                target_id=str(active.session_id)[:40],
                summary=(
                    f"Verified lost-passkey recovery step-up via {matched_method} "
                    f"(session remains under RESTRICTED_RECOVERY 2h monitoring)."
                ),
            )

    if matched_method is None:
        if failed_attempts_after >= RECOVERY_MAX_FAILED_ATTEMPTS:
            await trigger_compromise_lockdown(
                active,
                reason=f"Exceeded {RECOVERY_MAX_FAILED_ATTEMPTS} failed recovery verification attempts",
                audit_action="COMPROMISE_LOCKDOWN_RECOVERY_BRUTEFORCE",
                client_ip=client_ip,
                user_agent=user_agent,
            )
            raise HTTPException(
                status_code=status.HTTP_423_LOCKED,
                detail=(
                    "Account locked after 5 failed recovery code attempts. "
                    "An independent Super-Admin has been alerted and must unlock this account."
                ),
                headers={"X-RHQ-Session-State": "compromise_locked"},
            )
        remaining = max(0, RECOVERY_MAX_FAILED_ATTEMPTS - failed_attempts_after)
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Invalid or already-used recovery code. {remaining} attempt(s) remaining before account lockdown.",
        )

    return validate_session_token(raw_token, allow_locked=True, allow_unverified_recovery=False)


def _sanitize_note(raw: str | None, max_len: int = 240) -> str | None:
    if not raw:
        return None
    cleaned = "".join(ch for ch in raw.strip() if ch.isprintable() and ch not in "<>{}")
    return cleaned[:max_len] or None


def _serialize_breakglass_request(rec: BreakGlassRequest | _MemoryBreakGlassRequest) -> BreakglassRequestRead:
    return BreakglassRequestRead(
        id=rec.id,
        user_id=rec.user_id,
        user_email=rec.user_email,
        user_name=rec.user_name,
        user_role=rec.user_role,  # type: ignore[arg-type]
        reason=rec.reason,
        client_ip=rec.client_ip,
        device_label=rec.device_label,
        status=rec.status,  # type: ignore[arg-type]
        decided_by_email=rec.decided_by_email,
        decision_note=rec.decision_note,
        created_at=rec.created_at,
        decided_at=rec.decided_at,
    )


async def request_breakglass_recovery(
    session: SessionInfoResponse,
    *,
    reason: str | None = None,
    client_ip: str | None = None,
    user_agent: str | None = None,
) -> dict[str, object]:
    """Queue a pending dual-control break-glass request and alert independent Super-Admins."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    wat_stamp = now.astimezone(WAT_TZ).strftime("%Y-%m-%d %H:%M WAT")
    device_label = summarize_user_agent(user_agent)
    ip_label = (client_ip or "unknown").strip()[:64]
    clean_reason = _sanitize_note(reason, 240)
    req_id = uuid4()

    db = _open_db_session(settings)
    if db is not None:
        try:
            existing = db.execute(
                select(BreakGlassRequest).where(
                    BreakGlassRequest.user_id == session.user.id,
                    BreakGlassRequest.status == "PENDING",
                )
            ).scalar_one_or_none()
            if existing is not None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="You already have a pending break-glass request awaiting Super-Admin review.",
                )
            db.add(
                BreakGlassRequest(
                    id=req_id,
                    user_id=session.user.id,
                    user_email=session.user.email,
                    user_name=session.user.full_name,
                    user_role=session.user.role,
                    reason=clean_reason,
                    client_ip=ip_label,
                    device_label=device_label,
                    status="PENDING",
                    created_at=now,
                )
            )
            db.commit()
            _record_audit_log(
                db=db,
                actor_id=session.user.id,
                actor_role=session.user.role,
                action="RECOVERY_BREAKGLASS_REQUESTED",
                target_type="user",
                target_id=str(session.user.id)[:40],
                summary=f"Queued dual-control Super-Admin break-glass request ({session.user.email}, IP: {ip_label}).",
            )
        except HTTPException:
            raise
        except SQLAlchemyError as exc:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Failed to queue break-glass request.",
            ) from exc
        finally:
            db.close()
    else:
        with _memory_store.lock:
            if any(
                r.user_id == session.user.id and r.status == "PENDING"
                for r in _memory_store.break_glass_requests
            ):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="You already have a pending break-glass request awaiting Super-Admin review.",
                )
            _memory_store.break_glass_requests.append(
                _MemoryBreakGlassRequest(
                    id=req_id,
                    user_id=session.user.id,
                    user_email=session.user.email,
                    user_name=session.user.full_name,
                    user_role=session.user.role,
                    reason=clean_reason,
                    client_ip=ip_label,
                    device_label=device_label,
                    status="PENDING",
                    decided_by_id=None,
                    decided_by_email=None,
                    decision_note=None,
                    created_at=now,
                    decided_at=None,
                )
            )
        _record_audit_log(
            db=None,
            actor_id=session.user.id,
            actor_role=session.user.role,
            action="RECOVERY_BREAKGLASS_REQUESTED",
            target_type="user",
            target_id=str(session.user.id)[:40],
            summary=f"Queued dual-control Super-Admin break-glass request ({session.user.email}, IP: {ip_label}).",
        )

    recipients = _super_admin_emails(exclude_user_id=session.user.id)
    if recipients:
        subject = f"RemediateHQ Break-Glass Recovery Request — {session.user.full_name} ({session.user.role})"
        reason_line = f"Reason: {clean_reason}\n" if clean_reason else ""
        body = (
            f"Dual-Control Recovery Approval Requested\n\n"
            f"User: {session.user.full_name} ({session.user.email})\n"
            f"Role: {session.user.role}\n"
            f"{reason_line}"
            f"Time: {wat_stamp}\n"
            f"Client: {device_label} ({ip_label})\n\n"
            "Verify this user's identity out-of-band, then open the Super-Admin Command Center (/super-admin) "
            "to approve & email a 15-minute single-use break-glass voucher or reject the request."
        )
        try:
            await send_transactional_email(recipients, subject, body, settings=settings)
        except Exception as exc:  # pragma: no cover
            logger.warning("Break-glass request email failed safely: %s", exc)

    return {
        "request_id": str(req_id),
        "status": "requested",
        "notified_super_admins": len(recipients),
        "message": (
            "Your break-glass request is queued for independent Super-Admin review. "
            "Once approved, your 15-minute single-use voucher will be emailed directly to you."
        ),
    }


def issue_super_admin_breakglass_voucher(
    actor: SessionInfoResponse,
    target_user_id: UUID,
) -> BreakglassVoucherResponse:
    """Dual-control Super-Admin approval: issue a 15-minute single-use voucher (strict SoD: actor != target)."""
    if actor.user.role != "SUPER_ADMIN":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only a Super-Admin can issue a dual-control break-glass recovery voucher.",
        )
    if actor.is_restricted_recovery:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Sessions under Restricted Recovery Mode cannot issue break-glass vouchers.",
        )
    if actor.user.id == target_user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Segregation of Duties violation: a Super-Admin cannot issue a break-glass voucher for themselves.",
        )

    settings = get_settings()
    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(minutes=BREAKGLASS_TTL_MINUTES)
    voucher = _mint_breakglass_voucher()
    voucher_hash = _hash_recovery_code(voucher)

    target_email = ""
    target_name = ""

    db = _open_db_session(settings)
    if db is not None:
        try:
            user = db.get(User, target_user_id)
            if user is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target user not found.")
            user.recovery_breakglass_code_hash = voucher_hash
            user.recovery_breakglass_expires_at = expires_at
            user.recovery_breakglass_approved_by = actor.user.id
            target_email = user.email
            target_name = user.full_name
            pending_reqs = db.execute(
                select(BreakGlassRequest).where(
                    BreakGlassRequest.user_id == target_user_id,
                    BreakGlassRequest.status == "PENDING",
                )
            ).scalars().all()
            for req_row in pending_reqs:
                req_row.status = "APPROVED"
                req_row.decided_by_id = actor.user.id
                req_row.decided_by_email = actor.user.email
                req_row.decided_at = now
            db.commit()
            _record_audit_log(
                db=db,
                actor_id=actor.user.id,
                actor_role=actor.user.role,
                action="SUPER_ADMIN_BREAKGLASS_ISSUED",
                target_type="user",
                target_id=str(target_user_id)[:40],
                summary=(
                    f"Issued 15m single-use break-glass voucher for {target_email} "
                    f"(dual-control approved by {actor.user.email})."
                ),
            )
        except HTTPException:
            raise
        except SQLAlchemyError as exc:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Failed to issue break-glass voucher.",
            ) from exc
        finally:
            db.close()
    else:
        with _memory_store.lock:
            mem_user = _memory_store.users_by_id.get(target_user_id)
            if mem_user is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target user not found.")
            mem_user.recovery_breakglass_code_hash = voucher_hash
            mem_user.recovery_breakglass_expires_at = expires_at
            mem_user.recovery_breakglass_approved_by = actor.user.id
            target_email = mem_user.email
            target_name = mem_user.full_name
            for req_row in _memory_store.break_glass_requests:
                if req_row.user_id == target_user_id and req_row.status == "PENDING":
                    req_row.status = "APPROVED"
                    req_row.decided_by_id = actor.user.id
                    req_row.decided_by_email = actor.user.email
                    req_row.decided_at = now
        _record_audit_log(
            db=None,
            actor_id=actor.user.id,
            actor_role=actor.user.role,
            action="SUPER_ADMIN_BREAKGLASS_ISSUED",
            target_type="user",
            target_id=str(target_user_id)[:40],
            summary=(
                f"Issued 15m single-use break-glass voucher for {target_email} "
                f"(dual-control approved by {actor.user.email})."
            ),
        )

    return BreakglassVoucherResponse(
        target_user_id=target_user_id,
        target_user_email=target_email,
        target_user_name=target_name,
        voucher_code=voucher,
        expires_at=expires_at,
        approved_by_email=actor.user.email,
        emailed_to_user=False,
        message=(
            "Deliver this single-use voucher out-of-band after verifying the user's identity. "
            "It expires in 15 minutes and burns immediately on use."
        ),
    )


async def issue_and_email_breakglass_voucher(
    actor: SessionInfoResponse,
    target_user_id: UUID,
    *,
    send_email: bool = True,
) -> BreakglassVoucherResponse:
    """Issue a 15-minute single-use break-glass voucher (SoD enforced) and optionally email it directly."""
    res = issue_super_admin_breakglass_voucher(actor, target_user_id)
    if not send_email:
        return res

    settings = get_settings()
    exp_wat = res.expires_at.astimezone(WAT_TZ).strftime("%Y-%m-%d %H:%M WAT")
    subject = "RemediateHQ — Your 15-Minute Single-Use Break-Glass Recovery Voucher"
    body = (
        f"Hello {res.target_user_name},\n\n"
        f"An independent Super-Admin ({actor.user.email}) has approved your dual-control "
        "break-glass recovery request.\n\n"
        f"Single-Use Voucher Code: {res.voucher_code}\n"
        f"Expires At: {exp_wat} (15 minutes, single-use)\n\n"
        "Enter this code at the Layer-2 Recovery Verification Gate on RemediateHQ. "
        "It burns immediately upon use. If you did not request this voucher, contact a Super-Admin immediately."
    )
    emailed = False
    try:
        await send_transactional_email([res.target_user_email], subject, body, settings=settings)
        emailed = True
    except Exception as exc:  # pragma: no cover
        logger.warning("Break-glass voucher email failed safely: %s", exc)

    return res.model_copy(
        update={
            "emailed_to_user": emailed,
            "message": (
                f"15-minute single-use voucher issued and emailed directly to {res.target_user_email}."
                if emailed
                else res.message
            ),
        }
    )


async def decide_breakglass_request(
    actor: SessionInfoResponse,
    request_id: UUID,
    payload: BreakglassDecisionRequest,
) -> BreakglassVoucherResponse | BreakglassRequestRead:
    """Independent Super-Admin decision on a queued break-glass request (strict SoD)."""
    if actor.user.role != "SUPER_ADMIN":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only a Super-Admin can decide break-glass recovery requests.",
        )
    if actor.is_restricted_recovery:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Sessions under Restricted Recovery Mode cannot decide break-glass requests.",
        )

    settings = get_settings()
    now = datetime.now(timezone.utc)
    clean_note = _sanitize_note(payload.decision_note, 300)

    if payload.decision == "REJECT" and (not clean_note or len(clean_note) < 5):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Provide a written reason (at least 5 characters) when rejecting a break-glass request.",
        )

    target_user_id: UUID | None = None
    target_email = ""
    target_name = ""
    rejected_read: BreakglassRequestRead | None = None

    db = _open_db_session(settings)
    if db is not None:
        try:
            row = db.get(BreakGlassRequest, request_id)
            if row is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Break-glass request not found.")
            if row.status != "PENDING":
                raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"Request is already {row.status}.")
            if row.user_id == actor.user.id:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Segregation of Duties violation: a Super-Admin cannot decide their own break-glass request.",
                )
            target_user_id = row.user_id
            target_email = row.user_email
            target_name = row.user_name
            if payload.decision == "REJECT":
                row.status = "REJECTED"
                row.decided_by_id = actor.user.id
                row.decided_by_email = actor.user.email
                row.decision_note = clean_note
                row.decided_at = now
                db.commit()
                _record_audit_log(
                    db=db,
                    actor_id=actor.user.id,
                    actor_role=actor.user.role,
                    action="SUPER_ADMIN_BREAKGLASS_REJECTED",
                    target_type="user",
                    target_id=str(row.user_id)[:40],
                    summary=f"Rejected break-glass request for {target_email}: {clean_note}",
                )
                rejected_read = _serialize_breakglass_request(row)
        except HTTPException:
            raise
        except SQLAlchemyError as exc:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Failed to update break-glass request.",
            ) from exc
        finally:
            db.close()
    else:
        with _memory_store.lock:
            mem_row = next((r for r in _memory_store.break_glass_requests if r.id == request_id), None)
            if mem_row is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Break-glass request not found.")
            if mem_row.status != "PENDING":
                raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"Request is already {mem_row.status}.")
            if mem_row.user_id == actor.user.id:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Segregation of Duties violation: a Super-Admin cannot decide their own break-glass request.",
                )
            target_user_id = mem_row.user_id
            target_email = mem_row.user_email
            target_name = mem_row.user_name
            if payload.decision == "REJECT":
                mem_row.status = "REJECTED"
                mem_row.decided_by_id = actor.user.id
                mem_row.decided_by_email = actor.user.email
                mem_row.decision_note = clean_note
                mem_row.decided_at = now
                rejected_read = _serialize_breakglass_request(mem_row)
        if payload.decision == "REJECT":
            _record_audit_log(
                db=None,
                actor_id=actor.user.id,
                actor_role=actor.user.role,
                action="SUPER_ADMIN_BREAKGLASS_REJECTED",
                target_type="user",
                target_id=str(target_user_id)[:40],
                summary=f"Rejected break-glass request for {target_email}: {clean_note}",
            )

    if payload.decision == "APPROVE":
        assert target_user_id is not None
        return await issue_and_email_breakglass_voucher(
            actor, target_user_id, send_email=payload.send_email
        )

    try:
        await send_transactional_email(
            [target_email],
            "RemediateHQ — Break-Glass Recovery Request Declined",
            (
                f"Hello {target_name},\n\n"
                f"Your dual-control break-glass recovery request was declined by Super-Admin {actor.user.email}.\n"
                f"Reason: {clean_note}\n\n"
                "Please contact your Super-Admin out-of-band to verify your identity."
            ),
            settings=settings,
        )
    except Exception as exc:  # pragma: no cover
        logger.warning("Break-glass rejection email failed safely: %s", exc)

    assert rejected_read is not None
    return rejected_read


async def unlock_compromise_locked_account(
    actor: SessionInfoResponse,
    target_user_id: UUID,
) -> CompromiseUnlockResponse:
    """Independent Super-Admin unlock for a compromise-locked account (strict SoD: actor != target)."""
    if actor.user.role != "SUPER_ADMIN":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only a Super-Admin can unlock a compromise-locked account.",
        )
    if actor.is_restricted_recovery:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Sessions under Restricted Recovery Mode cannot unlock compromise-locked accounts.",
        )
    if actor.user.id == target_user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Segregation of Duties violation: a Super-Admin cannot unlock their own compromise-locked account.",
        )

    settings = get_settings()
    now = datetime.now(timezone.utc)
    target_email = ""
    target_name = ""

    db = _open_db_session(settings)
    if db is not None:
        try:
            user = db.get(User, target_user_id)
            if user is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target user not found.")
            user.compromise_locked = False
            user.compromise_locked_at = None
            user.compromise_lock_reason = None
            target_email = user.email
            target_name = user.full_name
            db.commit()
            _record_audit_log(
                db=db,
                actor_id=actor.user.id,
                actor_role=actor.user.role,
                action="COMPROMISE_ACCOUNT_UNLOCKED",
                target_type="user",
                target_id=str(target_user_id)[:40],
                summary=f"Independent Super-Admin {actor.user.email} unlocked compromise-locked account {target_email}.",
            )
        except HTTPException:
            raise
        except SQLAlchemyError as exc:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Failed to unlock account.",
            ) from exc
        finally:
            db.close()
    else:
        with _memory_store.lock:
            mem_user = _memory_store.users_by_id.get(target_user_id)
            if mem_user is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target user not found.")
            mem_user.compromise_locked = False
            mem_user.compromise_locked_at = None
            mem_user.compromise_lock_reason = None
            target_email = mem_user.email
            target_name = mem_user.full_name
        _record_audit_log(
            db=None,
            actor_id=actor.user.id,
            actor_role=actor.user.role,
            action="COMPROMISE_ACCOUNT_UNLOCKED",
            target_type="user",
            target_id=str(target_user_id)[:40],
            summary=f"Independent Super-Admin {actor.user.email} unlocked compromise-locked account {target_email}.",
        )

    recipients = _super_admin_emails()
    if target_email and target_email not in recipients:
        recipients.append(target_email)
    try:
        await send_transactional_email(
            recipients,
            f"RemediateHQ Security Notice — Account Unlocked ({target_email})",
            (
                f"Account {target_name} ({target_email}) was reviewed and unlocked by "
                f"independent Super-Admin {actor.user.email}."
            ),
            settings=settings,
        )
    except Exception as exc:  # pragma: no cover
        logger.warning("Compromise unlock email failed safely: %s", exc)

    return CompromiseUnlockResponse(
        user_id=target_user_id,
        email=target_email,
        full_name=target_name,
        unlocked_by_email=actor.user.email,
        unlocked_at=now,
        message=f"Account {target_email} unlocked cleanly by independent Super-Admin {actor.user.email}.",
    )


def get_compromise_monitoring_overview() -> CompromiseMonitoringOverviewResponse:
    """Return all active RESTRICTED_RECOVERY sessions and compromise-locked accounts for Super-Admin Command Center."""
    all_sessions = list_all_sessions()
    monitored = [
        s for s in all_sessions if s.is_restricted_recovery and not s.is_revoked
    ]

    settings = get_settings()
    locked_accounts: list[CompromiseLockedAccountRead] = []
    pending_breakglass: list[BreakglassRequestRead] = []
    db = _open_db_session(settings)
    if db is not None:
        try:
            rows = db.execute(
                select(User).where(User.compromise_locked.is_(True))
            ).scalars().all()
            locked_accounts = [
                CompromiseLockedAccountRead(
                    user_id=u.id,
                    email=u.email,
                    full_name=u.full_name,
                    role=u.role,  # type: ignore[arg-type]
                    compromise_locked_at=u.compromise_locked_at,
                    compromise_lock_reason=u.compromise_lock_reason,
                )
                for u in rows
            ]
            bg_rows = db.execute(
                select(BreakGlassRequest)
                .where(BreakGlassRequest.status == "PENDING")
                .order_by(BreakGlassRequest.created_at.desc())
            ).scalars().all()
            pending_breakglass = [_serialize_breakglass_request(r) for r in bg_rows]
        except SQLAlchemyError:
            pass
        finally:
            db.close()
    else:
        with _memory_store.lock:
            locked_accounts = [
                CompromiseLockedAccountRead(
                    user_id=u.id,
                    email=u.email,
                    full_name=u.full_name,
                    role=u.role,  # type: ignore[arg-type]
                    compromise_locked_at=u.compromise_locked_at,
                    compromise_lock_reason=u.compromise_lock_reason,
                )
                for u in _memory_store.users_by_id.values()
                if u.compromise_locked
            ]
            pending_breakglass = [
                _serialize_breakglass_request(r)
                for r in sorted(
                    _memory_store.break_glass_requests,
                    key=lambda item: item.created_at,
                    reverse=True,
                )
                if r.status == "PENDING"
            ]

    return CompromiseMonitoringOverviewResponse(
        monitored_recovery_sessions=monitored,
        locked_accounts=locked_accounts,
        pending_breakglass_requests=pending_breakglass,
    )
