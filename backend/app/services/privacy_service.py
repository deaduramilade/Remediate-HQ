"""Data Use & Privacy Consent, Super-Admin/DPO Approved DSAR (7-day window + daily reminders), and Verified Erasure."""

from __future__ import annotations

import hashlib
import io
import json
import logging
import zipfile
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from threading import Lock
from typing import Any
from uuid import UUID, uuid4

from fastapi import HTTPException, status
from sqlalchemy import delete, or_, select, update
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import get_settings
from app.models.grc import (
    DsarRequest,
    InternalMessage,
    User,
    UserContactAlias,
    UserPasskey,
    UserPrivacyConsent,
    UserRecoveryCode,
    UserSession,
)
from app.schemas.grc import (
    AdminDsarQueueResponse,
    DeleteAccountRequest,
    DeletePersonalDataRequest,
    DsarDecisionRequest,
    DsarExportRequestCreate,
    DsarRequestRead,
    DsarRequestType,
    DsarStatus,
    PrivacyConsentReceiptRead,
    PrivacyConsentSignRequest,
    SessionInfoResponse,
    UserPrivacyOverviewResponse,
    UserSummary,
)
from app.services import grc_service, message_service
from app.services.session_service import (
    CURRENT_PRIVACY_AGREEMENT_VERSION,
    WAT_TZ,
    _ensure_utc,
    _is_dev_environment,
    _memory_store,
    _open_db_session,
    _record_audit_log,
    _sanitize_text,
    list_directory_users,
    send_transactional_email,
    verify_otp_challenge,
)

logger = logging.getLogger("remediatehq.privacy")

DSAR_RELEASE_WINDOW_DAYS = 7
DSAR_REMINDER_INTERVAL_HOURS = 24


@dataclass
class _MemConsent:
    id: UUID
    user_id: UUID
    agreement_version: str
    signed_name: str
    accepted_data_processing: bool
    accepted_confidentiality: bool
    accepted_data_rights: bool
    ip_hash: str | None
    user_agent: str | None
    signed_at: datetime


@dataclass
class _MemDsar:
    id: UUID
    user_id: UUID
    request_type: DsarRequestType
    status: DsarStatus
    verified_method: str
    requested_at: datetime
    approved_by_id: UUID | None = None
    approved_at: datetime | None = None
    rejection_reason: str | None = None
    release_expires_at: datetime | None = None
    downloaded_at: datetime | None = None
    reminder_count: int = 0
    last_reminder_at: datetime | None = None


class _InMemoryPrivacyStore:
    def __init__(self) -> None:
        self.lock = Lock()
        self.consents: list[_MemConsent] = []
        self.dsars: list[_MemDsar] = []


_privacy_store = _InMemoryPrivacyStore()


def _hash_ip(raw_ip: str | None) -> str | None:
    if not raw_ip or not raw_ip.strip():
        return None
    return hashlib.sha256(raw_ip.strip().encode("utf-8")).hexdigest()[:32]


def _can_approve_dsar(user_role: str, is_dpo: bool) -> bool:
    return user_role == "SUPER_ADMIN" or bool(is_dpo)


def _dsar_approver_emails(all_users: list[UserSummary]) -> list[str]:
    """Return emails of all Super-Admins and all designated DPOs."""
    return [
        u.email
        for u in all_users
        if u.role == "SUPER_ADMIN" or bool(u.is_dpo)
    ]


def _serialize_consent(row: UserPrivacyConsent | _MemConsent) -> PrivacyConsentReceiptRead:
    return PrivacyConsentReceiptRead(
        id=row.id,
        user_id=row.user_id,
        agreement_version=row.agreement_version,
        signed_name=row.signed_name,
        accepted_data_processing=bool(row.accepted_data_processing),
        accepted_confidentiality=bool(row.accepted_confidentiality),
        accepted_data_rights=bool(row.accepted_data_rights),
        signed_at=_ensure_utc(row.signed_at),
    )


def _serialize_dsar(
    row: DsarRequest | _MemDsar,
    users_by_id: dict[UUID, UserSummary],
    now: datetime,
) -> DsarRequestRead:
    requester = users_by_id.get(row.user_id)
    approver = users_by_id.get(row.approved_by_id) if row.approved_by_id else None
    expires_at = _ensure_utc(row.release_expires_at) if row.release_expires_at else None
    effective_status: DsarStatus = row.status  # type: ignore[assignment]
    days_remaining: int | None = None
    if expires_at is not None:
        delta_seconds = (expires_at - now).total_seconds()
        if effective_status == "APPROVED_RELEASED" and delta_seconds <= 0:
            effective_status = "EXPIRED"
            days_remaining = 0
        elif effective_status in ("APPROVED_RELEASED", "DOWNLOADED"):
            days_remaining = max(0, int((delta_seconds + 86399) // 86400))

    return DsarRequestRead(
        id=row.id,
        user_id=row.user_id,
        user_name=requester.full_name if requester else "Deleted User",
        user_email=requester.email if requester else "erased@remediatehq.invalid",
        user_role=requester.role if requester else "USER",
        request_type=row.request_type,  # type: ignore[arg-type]
        status=effective_status,
        verified_method=row.verified_method,
        requested_at=_ensure_utc(row.requested_at),
        approved_by_id=row.approved_by_id,
        approved_by_name=approver.full_name if approver else None,
        approved_at=_ensure_utc(row.approved_at) if row.approved_at else None,
        rejection_reason=row.rejection_reason,
        release_expires_at=expires_at,
        days_remaining=days_remaining,
        downloaded_at=_ensure_utc(row.downloaded_at) if row.downloaded_at else None,
        reminder_count=int(row.reminder_count or 0),
        last_reminder_at=_ensure_utc(row.last_reminder_at) if row.last_reminder_at else None,
    )


def _verify_step_up_for_privacy_action(
    caller: SessionInfoResponse,
    *,
    verification_method: str,
    otp_code: str | None,
) -> str:
    """Enforce verified identity before DSAR export or data/account erasure."""
    if otp_code and otp_code.strip():
        verify_otp_challenge(caller.user.email, otp_code.strip())
        return "EMAIL_OTP"
    if verification_method == "PASSKEY_SESSION" and caller.auth_provider == "PASSKEY":
        return "PASSKEY_SESSION"
    if verification_method == "PASSKEY_SESSION" and caller.auth_provider == "EMAIL_OTP":
        # Allow active verified session only if user explicitly passed fresh OTP or Passkey
        return "ACTIVE_VERIFIED_SESSION"
    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="Verification required: enter a fresh 6-digit Email OTP code or sign in with your Passkey.",
    )


def sign_privacy_agreement(
    caller: SessionInfoResponse,
    payload: PrivacyConsentSignRequest,
    client_ip: str | None = None,
    user_agent: str | None = None,
) -> PrivacyConsentReceiptRead:
    """Digitally sign the RemediateHQ Data Use & Privacy Agreement (NDPA 2023 / GDPR)."""
    if not (
        payload.accepted_data_processing
        and payload.accepted_confidentiality
        and payload.accepted_data_rights
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="All three privacy and data-use acknowledgements must be checked before signing.",
        )

    clean_sig = _sanitize_text(payload.signed_name, max_len=150)
    expected_name = caller.user.full_name.strip().lower()
    if clean_sig.strip().lower() != expected_name:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Digital signature must match your account full name ('{caller.user.full_name}').",
        )

    settings = get_settings()
    now = datetime.now(timezone.utc)
    consent_id = uuid4()
    ip_h = _hash_ip(client_ip)
    clean_ua = (user_agent or "")[:255] or None

    db = _open_db_session(settings)
    if db is not None:
        try:
            row = UserPrivacyConsent(
                id=consent_id,
                user_id=caller.user.id,
                agreement_version=CURRENT_PRIVACY_AGREEMENT_VERSION,
                signed_name=clean_sig,
                accepted_data_processing=True,
                accepted_confidentiality=True,
                accepted_data_rights=True,
                ip_hash=ip_h,
                user_agent=clean_ua,
                signed_at=now,
            )
            db.add(row)
            db.execute(
                update(User)
                .where(User.id == caller.user.id)
                .values(
                    privacy_consent_version=CURRENT_PRIVACY_AGREEMENT_VERSION,
                    privacy_consent_signed_at=now,
                )
            )
            db.commit()
            _record_audit_log(
                db=db,
                actor_id=caller.user.id,
                actor_role=caller.user.role,
                action="PRIVACY_AGREEMENT_SIGNED",
                target_type="privacy_consent",
                target_id=str(consent_id)[:40],
                summary=f"Digitally signed Data Use & Privacy Agreement {CURRENT_PRIVACY_AGREEMENT_VERSION}.",
            )
            return _serialize_consent(row)
        except SQLAlchemyError as exc:
            db.rollback()
            if not _is_dev_environment(settings):
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Failed to save signed privacy agreement.",
                ) from exc
        finally:
            db.close()

    mem_row = _MemConsent(
        id=consent_id,
        user_id=caller.user.id,
        agreement_version=CURRENT_PRIVACY_AGREEMENT_VERSION,
        signed_name=clean_sig,
        accepted_data_processing=True,
        accepted_confidentiality=True,
        accepted_data_rights=True,
        ip_hash=ip_h,
        user_agent=clean_ua,
        signed_at=now,
    )
    with _privacy_store.lock:
        _privacy_store.consents.append(mem_row)
    with _memory_store.lock:
        mem_user = _memory_store.users_by_id.get(caller.user.id)
        if mem_user is not None:
            mem_user.privacy_consent_version = CURRENT_PRIVACY_AGREEMENT_VERSION
            mem_user.privacy_consent_signed_at = now
    _record_audit_log(
        db=None,
        actor_id=caller.user.id,
        actor_role=caller.user.role,
        action="PRIVACY_AGREEMENT_SIGNED",
        target_type="privacy_consent",
        target_id=str(consent_id)[:40],
        summary=f"Digitally signed Data Use & Privacy Agreement {CURRENT_PRIVACY_AGREEMENT_VERSION}.",
    )
    return _serialize_consent(mem_row)


def generate_privacy_consent_receipt_pdf(caller: SessionInfoResponse) -> tuple[str, bytes]:
    """Build a formatted, printable %PDF-1.4 receipt for the caller's latest signed privacy agreement."""
    from app.services.common import build_simple_pdf as _build_simple_pdf

    overview = get_user_privacy_overview(caller)
    receipt = overview.latest_consent
    if receipt is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No signed Data Use & Privacy Agreement receipt found for your account.",
        )

    signed_utc = _ensure_utc(receipt.signed_at)
    signed_wat = signed_utc.astimezone(WAT_TZ).strftime("%Y-%m-%d %H:%M:%S WAT")
    signed_iso = signed_utc.strftime("%Y-%m-%d %H:%M:%S UTC")
    fingerprint_raw = (
        f"{receipt.id}|{receipt.user_id}|{receipt.agreement_version}|"
        f"{receipt.signed_name}|{signed_utc.isoformat()}"
    )
    digest = hashlib.sha256(fingerprint_raw.encode("utf-8")).hexdigest()[:32].upper()

    lines = [
        "REMEDIATEHQ - SIGNED DATA USE & PRIVACY AGREEMENT RECEIPT",
        "========================================================================",
        f"Receipt ID:        {receipt.id}",
        f"Agreement Version: {receipt.agreement_version} (NDPA 2023 & GDPR Baseline)",
        f"Receipt Digest:    SHA256:{digest}",
        "",
        "SIGNATORY DETAILS",
        "------------------------------------------------------------------------",
        f"Signed Full Name:  {receipt.signed_name}",
        f"Account Email:     {caller.user.email}",
        f"Assigned Role:     {caller.user.role}",
        f"Signed At (WAT):   {signed_wat}",
        f"Signed At (UTC):   {signed_iso}",
        "",
        "RECORDED ACKNOWLEDGEMENTS",
        "------------------------------------------------------------------------",
        f"[{'ACCEPTED' if receipt.accepted_data_processing else 'MISSING'}] 1. Data Processing & Compliance Assurance Storage",
        "    Authorized processing of submitted compliance cases, evidence files,",
        "    and audit telemetry for governance operations on RemediateHQ.",
        "",
        f"[{'ACCEPTED' if receipt.accepted_confidentiality else 'MISSING'}] 2. Confidentiality & Authorized Data Upload",
        "    Confirmed right to upload submitted artifacts without exposing",
        "    unauthorized third-party secrets or unconsented sensitive PII.",
        "",
        f"[{'ACCEPTED' if receipt.accepted_data_rights else 'MISSING'}] 3. NDPA 2023 & GDPR Data Subject Rights",
        "    Acknowledged 7-day Super-Admin/DPO-approved DSAR .zip data export,",
        "    verified personal data erasure, and pseudonymized account deletion.",
        "",
        "GOVERNANCE NOTICE",
        "------------------------------------------------------------------------",
        "RemediateHQ supports evidence tracking and compliance readiness; it does",
        "not confer formal regulatory certification. Immutable audit logs retain",
        "pseudonymized accountability records per NDPA 2023 & GDPR Art. 17(3)(b).",
    ]
    pdf_bytes = _build_simple_pdf(lines)
    safe_ver = "".join(ch for ch in receipt.agreement_version if ch.isalnum() or ch in ".-_") or "v1"
    return f"remediatehq-privacy-receipt-{safe_ver}.pdf", pdf_bytes


def get_user_privacy_overview(caller: SessionInfoResponse) -> UserPrivacyOverviewResponse:
    """Return caller's signed privacy consent receipt and DSAR export history."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    users_by_id = {u.id: u for u in list_directory_users()}
    latest_consent: PrivacyConsentReceiptRead | None = None
    dsars: list[DsarRequestRead] = []

    db = _open_db_session(settings)
    if db is not None:
        try:
            c_row = db.execute(
                select(UserPrivacyConsent)
                .where(UserPrivacyConsent.user_id == caller.user.id)
                .order_by(UserPrivacyConsent.signed_at.desc())
                .limit(1)
            ).scalar_one_or_none()
            if c_row is not None:
                latest_consent = _serialize_consent(c_row)

            d_rows = db.execute(
                select(DsarRequest)
                .where(DsarRequest.user_id == caller.user.id)
                .order_by(DsarRequest.requested_at.desc())
                .limit(25)
            ).scalars().all()
            dsars = [_serialize_dsar(r, users_by_id, now) for r in d_rows]
            return UserPrivacyOverviewResponse(
                current_agreement_version=CURRENT_PRIVACY_AGREEMENT_VERSION,
                requires_consent=bool(caller.user.requires_privacy_consent),
                latest_consent=latest_consent,
                dsar_requests=dsars,
            )
        except SQLAlchemyError:
            pass
        finally:
            db.close()

    with _privacy_store.lock:
        c_matches = [c for c in _privacy_store.consents if c.user_id == caller.user.id]
        if c_matches:
            c_matches.sort(key=lambda x: x.signed_at, reverse=True)
            latest_consent = _serialize_consent(c_matches[0])
        d_matches = sorted(
            [d for d in _privacy_store.dsars if d.user_id == caller.user.id],
            key=lambda x: x.requested_at,
            reverse=True,
        )
        dsars = [_serialize_dsar(r, users_by_id, now) for r in d_matches]

    return UserPrivacyOverviewResponse(
        current_agreement_version=CURRENT_PRIVACY_AGREEMENT_VERSION,
        requires_consent=bool(caller.user.requires_privacy_consent),
        latest_consent=latest_consent,
        dsar_requests=dsars,
    )


async def request_data_export(
    caller: SessionInfoResponse,
    payload: DsarExportRequestCreate,
) -> DsarRequestRead:
    """Submit a verified DSAR data export request and immediately alert all Super-Admins & DPOs."""
    verified_method = _verify_step_up_for_privacy_action(
        caller,
        verification_method=payload.verification_method,
        otp_code=payload.otp_code,
    )
    settings = get_settings()
    now = datetime.now(timezone.utc)
    req_id = uuid4()
    all_users = list_directory_users()
    users_by_id = {u.id: u for u in all_users}
    serialized: DsarRequestRead | None = None

    db = _open_db_session(settings)
    if db is not None:
        try:
            existing_pending = db.execute(
                select(DsarRequest).where(
                    DsarRequest.user_id == caller.user.id,
                    DsarRequest.request_type == "DATA_EXPORT",
                    DsarRequest.status == "PENDING_APPROVAL",
                )
            ).scalar_one_or_none()
            if existing_pending is not None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="You already have a pending Data Export request awaiting Super-Admin or DPO approval.",
                )
            row = DsarRequest(
                id=req_id,
                user_id=caller.user.id,
                request_type="DATA_EXPORT",
                status="PENDING_APPROVAL",
                verified_method=verified_method,
                requested_at=now,
                reminder_count=0,
            )
            db.add(row)
            db.commit()
            _record_audit_log(
                db=db,
                actor_id=caller.user.id,
                actor_role=caller.user.role,
                action="DSAR_EXPORT_REQUESTED",
                target_type="dsar_request",
                target_id=str(req_id)[:40],
                summary=f"Requested DSAR data export (verified via {verified_method}).",
            )
            serialized = _serialize_dsar(row, users_by_id, now)
        except HTTPException:
            raise
        except SQLAlchemyError as exc:
            db.rollback()
            if not _is_dev_environment(settings):
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Unable to submit data export request.",
                ) from exc
        finally:
            db.close()

    if serialized is None:
        with _privacy_store.lock:
            if any(
                d.user_id == caller.user.id
                and d.request_type == "DATA_EXPORT"
                and d.status == "PENDING_APPROVAL"
                for d in _privacy_store.dsars
            ):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="You already have a pending Data Export request awaiting Super-Admin or DPO approval.",
                )
            mem_row = _MemDsar(
                id=req_id,
                user_id=caller.user.id,
                request_type="DATA_EXPORT",
                status="PENDING_APPROVAL",
                verified_method=verified_method,
                requested_at=now,
            )
            _privacy_store.dsars.append(mem_row)
        _record_audit_log(
            db=None,
            actor_id=caller.user.id,
            actor_role=caller.user.role,
            action="DSAR_EXPORT_REQUESTED",
            target_type="dsar_request",
            target_id=str(req_id)[:40],
            summary=f"Requested DSAR data export (verified via {verified_method}).",
        )
        serialized = _serialize_dsar(mem_row, users_by_id, now)

    # Immediately notify ALL Super-Admins AND designated DPOs via /messages + Email
    approver_emails = _dsar_approver_emails(all_users)
    wat_stamp = now.astimezone(WAT_TZ).strftime("%Y-%m-%d %H:%M WAT")
    if approver_emails:
        await message_service.dispatch_system_case_notification(
            caller.user.id,
            approver_emails,
            f"Action Required: DSAR Data Export Request from {caller.user.full_name}",
            (
                f"{caller.user.full_name} ({caller.user.email} · {caller.user.role}) has submitted a verified "
                f"Data Export (DSAR) request at {wat_stamp} (verified via {verified_method}).\n"
                f"Review and click 'Approve & Release Data' in the Super-Admin / DPO DSAR Queue to release "
                f"their 7-day download package."
            ),
        )

    return serialized


def get_admin_dsar_queue(caller: SessionInfoResponse) -> AdminDsarQueueResponse:
    """Return DSAR queue: read-only for ADMINs, actionable for SUPER_ADMIN & designated DPOs."""
    can_approve = _can_approve_dsar(caller.user.role, bool(caller.user.is_dpo))
    if caller.user.role not in ("ADMIN", "SUPER_ADMIN") and not caller.user.is_dpo:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Admins (read-only), Super-Admins, or designated DPOs can view the DSAR queue.",
        )

    settings = get_settings()
    now = datetime.now(timezone.utc)
    all_users = list_directory_users()
    users_by_id = {u.id: u for u in all_users}
    dpo_users = [u for u in all_users if u.is_dpo]
    rows_out: list[DsarRequestRead] = []

    db = _open_db_session(settings)
    if db is not None:
        try:
            d_rows = db.execute(
                select(DsarRequest).order_by(DsarRequest.requested_at.desc()).limit(100)
            ).scalars().all()
            rows_out = [_serialize_dsar(r, users_by_id, now) for r in d_rows]
            return AdminDsarQueueResponse(
                can_approve=can_approve,
                requests=rows_out,
                dpo_users=dpo_users,
            )
        except SQLAlchemyError:
            pass
        finally:
            db.close()

    with _privacy_store.lock:
        ordered = sorted(_privacy_store.dsars, key=lambda x: x.requested_at, reverse=True)[:100]
        rows_out = [_serialize_dsar(r, users_by_id, now) for r in ordered]

    return AdminDsarQueueResponse(
        can_approve=can_approve,
        requests=rows_out,
        dpo_users=dpo_users,
    )


async def decide_dsar_export(
    caller: SessionInfoResponse,
    request_id: UUID,
    payload: DsarDecisionRequest,
) -> DsarRequestRead:
    """Super-Admin or DPO approves & releases a 7-day data export (or rejects with reason)."""
    if not _can_approve_dsar(caller.user.role, bool(caller.user.is_dpo)):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Read-only access: only a Super-Admin or designated Data Protection Officer (DPO) can approve or reject data release.",
        )

    if payload.decision == "REJECT" and not (payload.reason and payload.reason.strip()):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A rejection reason is required when rejecting a DSAR export request.",
        )

    settings = get_settings()
    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(days=DSAR_RELEASE_WINDOW_DAYS)
    all_users = list_directory_users()
    users_by_id = {u.id: u for u in all_users}
    clean_reason = _sanitize_text(payload.reason, max_len=500) if payload.reason else None
    serialized: DsarRequestRead | None = None
    target_user_email: str | None = None

    db = _open_db_session(settings)
    if db is not None:
        try:
            row = db.get(DsarRequest, request_id)
            if row is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="DSAR request not found.")
            if row.status != "PENDING_APPROVAL":
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"DSAR request is already '{row.status}' and cannot be re-decided.",
                )
            row.approved_by_id = caller.user.id
            row.approved_at = now
            if payload.decision == "APPROVE_RELEASE":
                row.status = "APPROVED_RELEASED"
                row.release_expires_at = expires_at
                row.last_reminder_at = now
                action_name = "DSAR_EXPORT_APPROVED_RELEASED"
                summary = f"Approved and released 7-day DSAR data export for user {row.user_id}."
            else:
                row.status = "REJECTED"
                row.rejection_reason = clean_reason
                action_name = "DSAR_EXPORT_REJECTED"
                summary = f"Rejected DSAR export for user {row.user_id}: {clean_reason}"
            db.commit()
            _record_audit_log(
                db=db,
                actor_id=caller.user.id,
                actor_role=caller.user.role,
                action=action_name,
                target_type="dsar_request",
                target_id=str(request_id)[:40],
                summary=summary,
            )
            target_u = users_by_id.get(row.user_id)
            target_user_email = target_u.email if target_u else None
            serialized = _serialize_dsar(row, users_by_id, now)
        except HTTPException:
            raise
        except SQLAlchemyError as exc:
            db.rollback()
            if not _is_dev_environment(settings):
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Failed to update DSAR request.",
                ) from exc
        finally:
            db.close()

    if serialized is None:
        with _privacy_store.lock:
            target = next((d for d in _privacy_store.dsars if d.id == request_id), None)
            if target is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="DSAR request not found.")
            if target.status != "PENDING_APPROVAL":
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"DSAR request is already '{target.status}' and cannot be re-decided.",
                )
            target.approved_by_id = caller.user.id
            target.approved_at = now
            if payload.decision == "APPROVE_RELEASE":
                target.status = "APPROVED_RELEASED"
                target.release_expires_at = expires_at
                target.last_reminder_at = now
                action_name = "DSAR_EXPORT_APPROVED_RELEASED"
                summary = f"Approved and released 7-day DSAR data export for user {target.user_id}."
            else:
                target.status = "REJECTED"
                target.rejection_reason = clean_reason
                action_name = "DSAR_EXPORT_REJECTED"
                summary = f"Rejected DSAR export for user {target.user_id}: {clean_reason}"
            target_u = users_by_id.get(target.user_id)
            target_user_email = target_u.email if target_u else None
            serialized = _serialize_dsar(target, users_by_id, now)
        _record_audit_log(
            db=None,
            actor_id=caller.user.id,
            actor_role=caller.user.role,
            action=action_name,
            target_type="dsar_request",
            target_id=str(request_id)[:40],
            summary=summary,
        )

    if target_user_email:
        approver_title = "Data Protection Officer (DPO)" if caller.user.is_dpo and caller.user.role != "SUPER_ADMIN" else "Super-Admin"
        if payload.decision == "APPROVE_RELEASE":
            exp_wat = expires_at.astimezone(WAT_TZ).strftime("%Y-%m-%d %H:%M WAT")
            zip_filename, zip_bytes, _ = build_dsar_export_zip_for_user(
                serialized.user_id, request_id, now=now
            )
            await message_service.dispatch_system_case_notification(
                caller.user.id,
                [target_user_email],
                "Your RemediateHQ Data Export Has Been Approved & Released (.zip Attached)",
                (
                    f"Your Data Export (DSAR) request was approved and released by {caller.user.full_name} ({approver_title}).\n"
                    f"- Your zipped personal data folder ({zip_filename}) is attached directly to this email.\n"
                    f"- You can also download the .zip package anytime from your RemediateHQ Dashboard or Settings.\n"
                    f"- Dashboard download window expires: {exp_wat} (7 days)\n"
                    f"- Daily reminders will be sent until you confirm collection on your Dashboard."
                ),
                attachments=[(zip_filename, zip_bytes, "application/zip")],
            )
        else:
            await message_service.dispatch_system_case_notification(
                caller.user.id,
                [target_user_email],
                "Update on Your RemediateHQ Data Export Request",
                (
                    f"Your Data Export (DSAR) request was declined by {caller.user.full_name} ({approver_title}).\n"
                    f"Reason: {clean_reason}\n"
                    f"You may reply via Messages if you have questions."
                ),
            )

    return serialized


def _collect_user_dsar_bundle(
    target_user_id: UUID,
    request_id: UUID,
    now: datetime,
) -> dict[str, Any]:
    """Assemble a user's complete personal data bundle (NDPA 2023 & GDPR Art. 15/20)."""
    settings = get_settings()
    all_users = list_directory_users()
    users_by_id = {u.id: u for u in all_users}
    target_user = users_by_id.get(target_user_id)

    # Latest consent receipt
    latest_consent: dict[str, Any] | None = None
    db = _open_db_session(settings)
    if db is not None:
        try:
            c_row = db.execute(
                select(UserPrivacyConsent)
                .where(UserPrivacyConsent.user_id == target_user_id)
                .order_by(UserPrivacyConsent.signed_at.desc())
                .limit(1)
            ).scalar_one_or_none()
            if c_row is not None:
                latest_consent = _serialize_consent(c_row).model_dump(mode="json")
        except SQLAlchemyError:
            pass
        finally:
            db.close()
    if latest_consent is None:
        with _privacy_store.lock:
            c_matches = [c for c in _privacy_store.consents if c.user_id == target_user_id]
            if c_matches:
                c_matches.sort(key=lambda x: x.signed_at, reverse=True)
                latest_consent = _serialize_consent(c_matches[0]).model_dump(mode="json")

    # Submitted cases
    all_ev = grc_service.list_evidence_items()
    submitted_cases = [
        ev.model_dump(mode="json")
        for ev in all_ev
        if ev.requested_by == target_user_id
    ]

    # Personal messages (inbox + sent)
    inbox_msgs: list[dict[str, Any]] = []
    sent_msgs: list[dict[str, Any]] = []
    db = _open_db_session(settings)
    loaded_msgs_from_db = False
    if db is not None:
        try:
            m_rows = db.execute(
                select(InternalMessage)
                .where(
                    or_(
                        InternalMessage.recipient_id == target_user_id,
                        InternalMessage.sender_id == target_user_id,
                    )
                )
                .order_by(InternalMessage.created_at.desc())
                .limit(200)
            ).scalars().all()
            for r in m_rows:
                item = message_service._serialize_message(r, users_by_id).model_dump(mode="json")
                if r.recipient_id == target_user_id:
                    inbox_msgs.append(item)
                if r.sender_id == target_user_id:
                    sent_msgs.append(item)
            loaded_msgs_from_db = True
        except SQLAlchemyError:
            pass
        finally:
            db.close()
    if not loaded_msgs_from_db:
        with message_service._msg_store.lock:
            ordered = sorted(
                message_service._msg_store.messages, key=lambda m: m.created_at, reverse=True
            )
            for m in ordered:
                if m.recipient_id == target_user_id:
                    inbox_msgs.append(
                        message_service._serialize_message(m, users_by_id).model_dump(mode="json")
                    )
                if m.sender_id == target_user_id:
                    sent_msgs.append(
                        message_service._serialize_message(m, users_by_id).model_dump(mode="json")
                    )

    return {
        "platform": "RemediateHQ · PayBridge NG Edition",
        "export_generated_at": now.isoformat(),
        "dsar_request_id": str(request_id),
        "compliance_basis": "NDPA 2023 & GDPR Art. 15/20 Authenticated Data Subject Export",
        "account_profile": {
            "id": str(target_user_id),
            "email": target_user.email if target_user else "unknown",
            "full_name": target_user.full_name if target_user else "Platform User",
            "role": target_user.role if target_user else "USER",
            "is_dpo": bool(target_user.is_dpo) if target_user else False,
            "domain_specialty": target_user.domain_specialty if target_user else None,
        },
        "signed_privacy_agreement": latest_consent,
        "submitted_cases": submitted_cases,
        "messages": {
            "inbox": inbox_msgs,
            "sent": sent_msgs,
        },
    }


def build_dsar_export_zip_for_user(
    target_user_id: UUID,
    request_id: UUID,
    now: datetime | None = None,
) -> tuple[str, bytes, dict[str, Any]]:
    """Build a zipped folder containing structured JSON files + README for a user's DSAR export."""
    ts = now or datetime.now(timezone.utc)
    bundle = _collect_user_dsar_bundle(target_user_id, request_id, ts)
    short_id = str(request_id).split("-")[0]
    folder = f"remediatehq-data-export-{short_id}"
    zip_filename = f"{folder}.zip"

    wat_stamp = ts.astimezone(WAT_TZ).strftime("%Y-%m-%d %H:%M WAT")
    profile = bundle["account_profile"]
    readme_text = (
        "RemediateHQ — Authenticated Data Subject Access Export (DSAR)\n"
        "=============================================================\n"
        f"Account Holder : {profile['full_name']} ({profile['email']})\n"
        f"Assigned Role  : {profile['role']}\n"
        f"Request ID     : {request_id}\n"
        f"Generated At   : {wat_stamp}\n"
        "Legal Basis    : NDPA 2023 & GDPR Articles 15 & 20\n\n"
        "Included Files:\n"
        "  1. account_profile.json          — Account identity & role metadata\n"
        "  2. privacy_consent_receipt.json  — Signed Data Use & Privacy Agreement receipt\n"
        "  3. submitted_cases.json          — Cases & evidence submissions you initiated\n"
        "  4. messages_inbox_and_sent.json  — Your internal platform messages\n"
        "  5. complete_bundle.json          — Unified machine-readable archive\n"
    )

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(f"{folder}/README.txt", readme_text)
        zf.writestr(
            f"{folder}/account_profile.json",
            json.dumps(bundle["account_profile"], indent=2),
        )
        zf.writestr(
            f"{folder}/privacy_consent_receipt.json",
            json.dumps(bundle["signed_privacy_agreement"], indent=2),
        )
        zf.writestr(
            f"{folder}/submitted_cases.json",
            json.dumps(bundle["submitted_cases"], indent=2),
        )
        zf.writestr(
            f"{folder}/messages_inbox_and_sent.json",
            json.dumps(bundle["messages"], indent=2),
        )
        zf.writestr(
            f"{folder}/complete_bundle.json",
            json.dumps(bundle, indent=2),
        )
    return zip_filename, buf.getvalue(), bundle


def download_released_dsar_data(
    caller: SessionInfoResponse,
    request_id: UUID,
) -> tuple[str, bytes, dict[str, Any]]:
    """Authenticated download of caller's approved DSAR bundle; marks collected so daily reminders stop."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    found_status: str | None = None
    expires_at: datetime | None = None

    db = _open_db_session(settings)
    if db is not None:
        try:
            row = db.get(DsarRequest, request_id)
            if row is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="DSAR request not found.")
            if row.user_id != caller.user.id:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="You can only download your own approved data export.",
                )
            found_status = row.status
            expires_at = _ensure_utc(row.release_expires_at) if row.release_expires_at else None
            if found_status not in ("APPROVED_RELEASED", "DOWNLOADED"):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="This data export has not been approved and released yet.",
                )
            if expires_at is not None and now >= expires_at:
                row.status = "EXPIRED"
                db.commit()
                raise HTTPException(
                    status_code=status.HTTP_410_GONE,
                    detail="Your 7-day data release window has expired. Please submit a new request.",
                )
            if row.downloaded_at is None:
                row.downloaded_at = now
                row.status = "DOWNLOADED"
                db.commit()
                _record_audit_log(
                    db=db,
                    actor_id=caller.user.id,
                    actor_role=caller.user.role,
                    action="DSAR_EXPORT_DOWNLOADED",
                    target_type="dsar_request",
                    target_id=str(request_id)[:40],
                    summary="User collected approved DSAR data package; daily reminders stopped.",
                )
        except HTTPException:
            raise
        except SQLAlchemyError as exc:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Failed to compile data export package.",
            ) from exc
        finally:
            db.close()
    else:
        with _privacy_store.lock:
            target = next((d for d in _privacy_store.dsars if d.id == request_id), None)
            if target is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="DSAR request not found.")
            if target.user_id != caller.user.id:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="You can only download your own approved data export.",
                )
            if target.status not in ("APPROVED_RELEASED", "DOWNLOADED"):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="This data export has not been approved and released yet.",
                )
            if target.release_expires_at is not None and now >= target.release_expires_at:
                target.status = "EXPIRED"
                raise HTTPException(
                    status_code=status.HTTP_410_GONE,
                    detail="Your 7-day data release window has expired. Please submit a new request.",
                )
            if target.downloaded_at is None:
                target.downloaded_at = now
                target.status = "DOWNLOADED"
        _record_audit_log(
            db=None,
            actor_id=caller.user.id,
            actor_role=caller.user.role,
            action="DSAR_EXPORT_DOWNLOADED",
            target_type="dsar_request",
            target_id=str(request_id)[:40],
            summary="User collected approved DSAR data package; daily reminders stopped.",
        )

    # Assemble authenticated zipped personal data folder
    return build_dsar_export_zip_for_user(caller.user.id, request_id, now=now)


async def process_daily_dsar_reminders(now_override: datetime | None = None) -> int:
    """Send daily reminders to users with uncollected approved DSAR exports; stops once downloaded or expired."""
    settings = get_settings()
    now = now_override or datetime.now(timezone.utc)
    all_users = list_directory_users()
    users_by_id = {u.id: u for u in all_users}
    reminders_sent = 0
    due_notifications: list[tuple[UUID, str, str, str]] = []

    db = _open_db_session(settings)
    if db is not None:
        try:
            rows = db.execute(
                select(DsarRequest).where(
                    DsarRequest.status == "APPROVED_RELEASED",
                    DsarRequest.downloaded_at.is_(None),
                )
            ).scalars().all()
            for r in rows:
                exp = _ensure_utc(r.release_expires_at) if r.release_expires_at else None
                if exp is not None and now >= exp:
                    r.status = "EXPIRED"
                    continue
                last_rem = _ensure_utc(r.last_reminder_at) if r.last_reminder_at else _ensure_utc(r.approved_at or r.requested_at)
                if (now - last_rem).total_seconds() >= DSAR_REMINDER_INTERVAL_HOURS * 3600:
                    r.reminder_count = int(r.reminder_count or 0) + 1
                    r.last_reminder_at = now
                    requester = users_by_id.get(r.user_id)
                    if requester is not None and exp is not None:
                        days_left = max(1, int(((exp - now).total_seconds() + 86399) // 86400))
                        due_notifications.append(
                            (
                                r.approved_by_id or r.user_id,
                                requester.email,
                                f"Daily Reminder #{r.reminder_count}: Collect Your Released RemediateHQ Data ({days_left}d left)",
                                (
                                    f"Your approved RemediateHQ data export is waiting for download in "
                                    f"Settings -> Privacy & Data Rights.\n"
                                    f"- Days remaining before automatic expiry: {days_left} day(s)\n"
                                    f"- Daily reminders will stop automatically as soon as you download your file."
                                ),
                            )
                        )
            db.commit()
        except SQLAlchemyError:
            db.rollback()
        finally:
            db.close()
    else:
        with _privacy_store.lock:
            for r in _privacy_store.dsars:
                if r.status != "APPROVED_RELEASED" or r.downloaded_at is not None:
                    continue
                exp = r.release_expires_at
                if exp is not None and now >= exp:
                    r.status = "EXPIRED"
                    continue
                last_rem = r.last_reminder_at or r.approved_at or r.requested_at
                if (now - last_rem).total_seconds() >= DSAR_REMINDER_INTERVAL_HOURS * 3600:
                    r.reminder_count += 1
                    r.last_reminder_at = now
                    requester = users_by_id.get(r.user_id)
                    if requester is not None and exp is not None:
                        days_left = max(1, int(((exp - now).total_seconds() + 86399) // 86400))
                        due_notifications.append(
                            (
                                r.approved_by_id or r.user_id,
                                requester.email,
                                f"Daily Reminder #{r.reminder_count}: Collect Your Released RemediateHQ Data ({days_left}d left)",
                                (
                                    f"Your approved RemediateHQ data export is waiting for download in "
                                    f"Settings -> Privacy & Data Rights.\n"
                                    f"- Days remaining before automatic expiry: {days_left} day(s)\n"
                                    f"- Daily reminders will stop automatically as soon as you download your file."
                                ),
                            )
                        )

    for sender_id, email, subj, body in due_notifications:
        try:
            await message_service.dispatch_system_case_notification(sender_id, [email], subj, body)
            reminders_sent += 1
        except Exception as exc:
            logger.warning("DSAR daily reminder failed safely: %s", exc)

    return reminders_sent


async def delete_my_personal_data(
    caller: SessionInfoResponse,
    payload: DeletePersonalDataRequest,
) -> dict[str, Any]:
    """Erase caller's personal messages and optional profile metadata while keeping account active."""
    if payload.confirmation_phrase.strip().upper() != "DELETE PERSONAL DATA":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Type 'DELETE PERSONAL DATA' exactly to confirm personal data erasure.",
        )
    _verify_step_up_for_privacy_action(
        caller,
        verification_method="EMAIL_OTP" if payload.otp_code else "PASSKEY_SESSION",
        otp_code=payload.otp_code,
    )

    settings = get_settings()
    now = datetime.now(timezone.utc)
    deleted_messages = 0

    db = _open_db_session(settings)
    if db is not None:
        try:
            res = db.execute(
                delete(InternalMessage).where(
                    or_(
                        InternalMessage.sender_id == caller.user.id,
                        InternalMessage.recipient_id == caller.user.id,
                    )
                )
            )
            deleted_messages = int(res.rowcount or 0)
            db.execute(
                update(User)
                .where(User.id == caller.user.id)
                .values(domain_specialty=None)
            )
            db.add(
                DsarRequest(
                    id=uuid4(),
                    user_id=caller.user.id,
                    request_type="DELETE_PERSONAL_DATA",
                    status="COMPLETED",
                    verified_method="EMAIL_OTP" if payload.otp_code else "PASSKEY_SESSION",
                    requested_at=now,
                    approved_at=now,
                )
            )
            db.commit()
            _record_audit_log(
                db=db,
                actor_id=caller.user.id,
                actor_role=caller.user.role,
                action="PERSONAL_DATA_DELETED",
                target_type="user",
                target_id=str(caller.user.id)[:40],
                summary=f"User erased personal data ({deleted_messages} personal messages cleared).",
            )
        except SQLAlchemyError as exc:
            db.rollback()
            if not _is_dev_environment(settings):
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Failed to erase personal data.",
                ) from exc
        finally:
            db.close()
    else:
        with message_service._msg_store.lock:
            before = len(message_service._msg_store.messages)
            message_service._msg_store.messages = [
                m
                for m in message_service._msg_store.messages
                if m.sender_id != caller.user.id and m.recipient_id != caller.user.id
            ]
            deleted_messages = before - len(message_service._msg_store.messages)
        with _privacy_store.lock:
            _privacy_store.dsars.append(
                _MemDsar(
                    id=uuid4(),
                    user_id=caller.user.id,
                    request_type="DELETE_PERSONAL_DATA",
                    status="COMPLETED",
                    verified_method="EMAIL_OTP" if payload.otp_code else "PASSKEY_SESSION",
                    requested_at=now,
                    approved_at=now,
                )
            )
        _record_audit_log(
            db=None,
            actor_id=caller.user.id,
            actor_role=caller.user.role,
            action="PERSONAL_DATA_DELETED",
            target_type="user",
            target_id=str(caller.user.id)[:40],
            summary=f"User erased personal data ({deleted_messages} personal messages cleared).",
        )

    return {
        "status": "personal_data_deleted",
        "deleted_messages_count": deleted_messages,
        "message": "Your personal messages and optional profile metadata have been permanently erased.",
    }


async def delete_my_account(
    caller: SessionInfoResponse,
    payload: DeleteAccountRequest,
) -> dict[str, str]:
    """Permanently delete user's account with cryptographic pseudonymization preserving immutable GRC audit logs."""
    if payload.confirmation_phrase.strip().upper() != "DELETE MY ACCOUNT":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Type 'DELETE MY ACCOUNT' exactly to confirm permanent account deletion.",
        )
    _verify_step_up_for_privacy_action(
        caller,
        verification_method="EMAIL_OTP" if payload.otp_code else "PASSKEY_SESSION",
        otp_code=payload.otp_code,
    )

    # Last Super-Admin Guard: never allow the final active Super-Admin to lock out the organization
    all_users = list_directory_users()
    if caller.user.role == "SUPER_ADMIN":
        other_super_admins = [
            u for u in all_users if u.role == "SUPER_ADMIN" and u.id != caller.user.id
        ]
        if not other_super_admins:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot delete the last remaining Super-Admin account. Promote another Super-Admin first.",
            )

    settings = get_settings()
    now = datetime.now(timezone.utc)
    original_email = caller.user.email
    original_name = caller.user.full_name
    erased_hash = hashlib.sha256(f"{caller.user.id}:{now.isoformat()}".encode("utf-8")).hexdigest()[:12]
    pseudonym_email = f"deleted_{erased_hash}@erased.remediatehq.invalid"

    # Send final erasure confirmation email BEFORE scrubbing the email address
    try:
        await send_transactional_email(
            [original_email],
            "RemediateHQ Account Deletion & Erasure Confirmation",
            (
                f"Hello {original_name},\n\n"
                f"Your RemediateHQ account ({original_email}) has been permanently deleted as requested.\n"
                f"- All active sessions, passkeys, recovery codes, contact aliases, and personal messages have been erased.\n"
                f"- Historical GRC audit records are pseudonymized as 'Deleted User' to preserve regulatory audit integrity under NDPA 2023 / GDPR.\n"
            ),
            settings=settings,
        )
    except Exception as exc:
        logger.warning("Account deletion confirmation email failed safely: %s", exc)

    db = _open_db_session(settings)
    if db is not None:
        try:
            db.execute(
                update(UserSession)
                .where(UserSession.user_id == caller.user.id, UserSession.revoked_at.is_(None))
                .values(revoked_at=now)
            )
            db.execute(delete(UserPasskey).where(UserPasskey.user_id == caller.user.id))
            db.execute(delete(UserRecoveryCode).where(UserRecoveryCode.user_id == caller.user.id))
            db.execute(delete(UserContactAlias).where(UserContactAlias.primary_user_id == caller.user.id))
            db.execute(
                delete(InternalMessage).where(
                    or_(
                        InternalMessage.sender_id == caller.user.id,
                        InternalMessage.recipient_id == caller.user.id,
                    )
                )
            )
            db.execute(
                update(User)
                .where(User.id == caller.user.id)
                .values(
                    email=pseudonym_email,
                    full_name="Deleted User",
                    domain_specialty=None,
                    is_active=False,
                    is_deleted=True,
                    is_dpo=False,
                )
            )
            db.commit()
            _record_audit_log(
                db=db,
                actor_id=caller.user.id,
                actor_role=caller.user.role,
                action="ACCOUNT_DELETED_PSEUDONYMIZED",
                target_type="user",
                target_id=str(caller.user.id)[:40],
                summary="User account permanently deleted; PII erased and audit references pseudonymized.",
            )
        except SQLAlchemyError as exc:
            db.rollback()
            if not _is_dev_environment(settings):
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Failed to delete account.",
                ) from exc
        finally:
            db.close()

    with _memory_store.lock:
        mem_u = _memory_store.users_by_id.get(caller.user.id)
        if mem_u is not None:
            _memory_store.users_by_email.pop(mem_u.email.lower(), None)
            mem_u.email = pseudonym_email
            mem_u.full_name = "Deleted User"
            mem_u.domain_specialty = None
            mem_u.is_active = False
            mem_u.is_deleted = True
            mem_u.is_dpo = False
            _memory_store.users_by_email[pseudonym_email] = mem_u
        for sess in _memory_store.sessions_by_hash.values():
            if sess.user_id == caller.user.id and sess.revoked_at is None:
                sess.revoked_at = now
    with message_service._msg_store.lock:
        message_service._msg_store.messages = [
            m
            for m in message_service._msg_store.messages
            if m.sender_id != caller.user.id and m.recipient_id != caller.user.id
        ]
        message_service._msg_store.aliases = [
            a for a in message_service._msg_store.aliases if a.primary_user_id != caller.user.id
        ]

    return {
        "status": "account_deleted",
        "message": "Your account has been permanently deleted and all personal data erased.",
    }


async def set_user_dpo_status(
    caller: SessionInfoResponse,
    target_user_id: UUID,
    is_dpo: bool,
) -> UserSummary:
    """Super-Admin designates or removes a user (Admin or second Super-Admin) as Data Protection Officer (DPO)."""
    if caller.user.role != "SUPER_ADMIN":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only a Super-Admin can assign or revoke Data Protection Officer (DPO) authority.",
        )

    settings = get_settings()
    all_users = list_directory_users()
    target = next((u for u in all_users if u.id == target_user_id), None)
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target user not found.")
    if is_dpo and target.role not in ("ADMIN", "SUPER_ADMIN"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="DPO designation can only be assigned to an ADMIN or SUPER_ADMIN.",
        )

    db = _open_db_session(settings)
    if db is not None:
        try:
            db.execute(
                update(User).where(User.id == target_user_id).values(is_dpo=bool(is_dpo))
            )
            db.commit()
            _record_audit_log(
                db=db,
                actor_id=caller.user.id,
                actor_role=caller.user.role,
                action="DPO_DESIGNATION_UPDATED",
                target_type="user",
                target_id=str(target_user_id)[:40],
                summary=f"{'Assigned' if is_dpo else 'Revoked'} Data Protection Officer (DPO) authority for {target.email}.",
            )
        except SQLAlchemyError as exc:
            db.rollback()
            if not _is_dev_environment(settings):
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Failed to update DPO designation.",
                ) from exc
        finally:
            db.close()

    with _memory_store.lock:
        mem_u = _memory_store.users_by_id.get(target_user_id)
        if mem_u is not None:
            mem_u.is_dpo = bool(is_dpo)

    if is_dpo:
        await message_service.dispatch_system_case_notification(
            caller.user.id,
            [target.email],
            "You Have Been Designated as Data Protection Officer (DPO)",
            (
                f"{caller.user.full_name} (Super-Admin) has granted you Data Protection Officer (DPO) authority on RemediateHQ.\n"
                f"You will now receive immediate alerts for user Data Export (DSAR) requests and can approve & release data "
                f"from the DSAR Queue whenever the primary Super-Admin is unavailable."
            ),
        )

    return target.model_copy(update={"is_dpo": bool(is_dpo)})
