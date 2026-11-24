"""Authentication, Turnstile verification, OTP rate-limiting, and strict session enforcement."""

from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import json
import logging
import secrets
import smtplib
from collections import defaultdict, deque
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from threading import Lock
from typing import Any, Literal
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request as UrlRequest, urlopen
from uuid import NAMESPACE_DNS, UUID, uuid4, uuid5

try:
    import httpx
except ModuleNotFoundError:  # pragma: no cover - standard library fallback when httpx is absent
    httpx = None  # type: ignore[assignment]
from fastapi import HTTPException, Response, status
from sqlalchemy import inspect as sa_inspect, select, text, update
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.security import (
    PRIVILEGED_ROLES,
    compute_session_expiry,
    compute_session_lock_at,
    session_lock_minutes,
)
from app.db.session import Base, get_engine, get_session_factory, is_placeholder_database_url
from app.models.grc import AuditLog, OtpToken, User, UserSession
from app.schemas.grc import (
    ActiveSessionRead,
    AuthenticatedUserRead,
    AuthProvider,
    GovernanceStatusResponse,
    OAuthInitResponse,
    OtpRequestResponse,
    SessionInfoResponse,
    UserRole,
    UserSummary,
)

logger = logging.getLogger("remediatehq.auth")

OTP_RATE_LIMIT_MAX_REQUESTS = 5
OTP_RATE_LIMIT_WINDOW_SECONDS = 900  # 15 minutes
OTP_MAX_FAILED_ATTEMPTS = 3
OAUTH_STATE_COOKIE_NAME = "rhq_oauth_state"

_DEV_EPHEMERAL_PEPPER = secrets.token_bytes(32)


@dataclass
class _MemoryUser:
    id: UUID
    email: str
    full_name: str
    role: str
    domain_specialty: str | None
    is_active: bool
    created_at: datetime


@dataclass
class _MemoryOtp:
    id: UUID
    email: str
    code_hash: str
    attempts: int
    expires_at: datetime
    used_at: datetime | None
    created_at: datetime


@dataclass
class _MemorySession:
    id: UUID
    user_id: UUID
    token_hash: str
    auth_provider: str
    created_at: datetime
    expires_at: datetime
    revoked_at: datetime | None
    verified_at: datetime | None = None


@dataclass
class _OAuthStateRecord:
    state: str
    provider: Literal["google", "microsoft"]
    code_verifier: str
    expires_at: datetime


PAYBRIDGE_SEED_ACCOUNTS: tuple[tuple[str, str, str, str], ...] = (
    ("adaeze.okafor@paybridge.ng", "Adaeze Okafor", "CONTROL_OWNER", "Access Management"),
    ("funke.adeyemi@paybridge.ng", "Funke Adeyemi", "CONTROL_OWNER", "Asset Management"),
    ("chinedu.obi@paybridge.ng", "Chinedu Obi", "CONTROL_OWNER", "Backups"),
    ("musa.danjuma@paybridge.ng", "Musa Danjuma", "CONTROL_OWNER", "Incident Handling"),
    ("ngozi.eze@paybridge.ng", "Ngozi Eze", "CONTROL_OWNER", "Governance"),
    ("tunde.bakare@paybridge.ng", "Tunde Bakare", "EVIDENCE_REVIEWER", "Compliance & Testing"),
    ("kemi.folarin@paybridge.ng", "Kemi Folarin", "READ_ONLY_AUDITOR", "Internal Audit"),
    ("dolapo.johnson@paybridge.ng", "Dolapo Olayimika Johnson", "SUPER_ADMIN", "GRC Operations"),
    ("samuel.okunribido@paybridge.ng", "Samuel Okunribido", "SUPER_ADMIN", "Platform Governance"),
)


class _InMemoryAuthStore:
    """Thread-safe development fallback store when PostgreSQL is not provisioned locally."""

    def __init__(self) -> None:
        self.lock = Lock()
        self.users_by_email: dict[str, _MemoryUser] = {}
        self.users_by_id: dict[UUID, _MemoryUser] = {}
        self.otp_tokens: dict[str, list[_MemoryOtp]] = defaultdict(list)
        self.sessions_by_hash: dict[str, _MemorySession] = {}
        self.oauth_states: dict[str, _OAuthStateRecord] = {}
        self.rate_hits_ip: dict[str, deque[datetime]] = defaultdict(deque)
        self.rate_hits_email: dict[str, deque[datetime]] = defaultdict(deque)
        self.pending_full_names: dict[str, str] = {}
        self.audit_events: list[dict[str, str]] = []
        self._seed_paybridge_accounts_locked()

    def _seed_paybridge_accounts_locked(self) -> None:
        now = datetime.now(timezone.utc)
        for email, full_name, role, specialty in PAYBRIDGE_SEED_ACCOUNTS:
            uid = uuid5(NAMESPACE_DNS, f"paybridge-ng:{email}")
            user = _MemoryUser(
                id=uid,
                email=email,
                full_name=full_name,
                role=role,
                domain_specialty=specialty,
                is_active=True,
                created_at=now,
            )
            self.users_by_email[email] = user
            self.users_by_id[uid] = user

    def reset(self) -> None:
        with self.lock:
            self.users_by_email.clear()
            self.users_by_id.clear()
            self.otp_tokens.clear()
            self.sessions_by_hash.clear()
            self.oauth_states.clear()
            self.rate_hits_ip.clear()
            self.rate_hits_email.clear()
            self.pending_full_names.clear()
            self.audit_events.clear()
            self._seed_paybridge_accounts_locked()


_memory_store = _InMemoryAuthStore()


def list_directory_users() -> list[UserSummary]:
    """Return active PayBridge NG directory users ordered cleanly by role & name."""
    settings = get_settings()
    db = _open_db_session(settings)
    if db is not None:
        try:
            rows = db.execute(select(User).where(User.is_active.is_(True))).scalars().all()
            if rows:
                return [
                    UserSummary(
                        id=u.id,
                        email=u.email,
                        full_name=u.full_name,
                        role=u.role,  # type: ignore[arg-type]
                        domain_specialty=u.domain_specialty,
                    )
                    for u in sorted(rows, key=lambda item: item.full_name)
                ]
        except SQLAlchemyError:
            pass
        finally:
            db.close()

    with _memory_store.lock:
        users = [u for u in _memory_store.users_by_id.values() if u.is_active]
        return [
            UserSummary(
                id=u.id,
                email=u.email,
                full_name=u.full_name,
                role=u.role,  # type: ignore[arg-type]
                domain_specialty=u.domain_specialty,
            )
            for u in sorted(users, key=lambda item: item.full_name)
        ]


def _is_dev_environment(settings: Settings) -> bool:
    return settings.ENVIRONMENT.strip().lower() == "development"


def _is_placeholder_secret(value: str | None, *, extra_prefixes: tuple[str, ...] = ()) -> bool:
    if not value or not value.strip():
        return True
    lowered = value.strip().lower()
    if any(lowered.startswith(prefix.lower()) for prefix in extra_prefixes):
        return True
    return any(
        marker in lowered
        for marker in ("placeholder", "replace_with", "changeme", "dummy", "<", ">")
    )


def _has_real_turnstile_secret(settings: Settings) -> bool:
    return not _is_placeholder_secret(settings.CLOUDFLARE_TURNSTILE_SECRET_KEY)


def _oauth_secret_ok(secret: str | None, *, require_present: bool) -> bool:
    if secret is None:
        return not require_present
    return not _is_placeholder_secret(secret)


def _is_google_oauth_configured(settings: Settings, *, require_secret: bool = True) -> bool:
    return (
        not _is_placeholder_secret(settings.GOOGLE_CLIENT_ID, extra_prefixes=("your-google-",))
        and _oauth_secret_ok(settings.GOOGLE_CLIENT_SECRET, require_present=require_secret)
        and bool(settings.GOOGLE_REDIRECT_URI and settings.GOOGLE_REDIRECT_URI.strip())
    )


def _is_microsoft_oauth_configured(settings: Settings, *, require_secret: bool = True) -> bool:
    return (
        not _is_placeholder_secret(
            settings.MICROSOFT_CLIENT_ID,
            extra_prefixes=("00000000-0000-0000-0000-000000000000",),
        )
        and _oauth_secret_ok(settings.MICROSOFT_CLIENT_SECRET, require_present=require_secret)
        and bool(settings.MICROSOFT_REDIRECT_URI and settings.MICROSOFT_REDIRECT_URI.strip())
    )


def _require_non_dev_session_secret(settings: Settings) -> None:
    """Fail closed in staging/production when SESSION_SECRET_KEY is missing or a placeholder."""
    env = settings.ENVIRONMENT.strip().lower()
    if env in ("development", "dev", "local", "test", "testing"):
        return
    if _is_placeholder_secret(settings.SESSION_SECRET_KEY):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="SESSION_SECRET_KEY must be configured cleanly in non-development environments.",
        )


def _get_otp_pepper(settings: Settings) -> bytes:
    pepper = settings.OTP_PEPPER_SECRET
    if pepper and pepper.strip() and "placeholder" not in pepper.lower():
        return pepper.strip().encode("utf-8")
    if _is_dev_environment(settings):
        return _DEV_EPHEMERAL_PEPPER
    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="OTP_PEPPER_SECRET must be configured in non-development environments.",
    )


def _hash_otp_code(email: str, otp_code: str, settings: Settings) -> str:
    pepper = _get_otp_pepper(settings)
    message = f"{email.strip().lower()}:{otp_code.strip()}".encode("utf-8")
    return hmac.new(pepper, message, hashlib.sha256).hexdigest()


def _hash_session_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


_session_lock_columns_checked: set[str] = set()
_session_lock_column_guard = Lock()


def _ensure_session_lock_column(engine: Any) -> None:
    """Idempotently add `user_sessions.verified_at` to databases created before the lock feature.

    `create_all` never alters existing tables, so older PostgreSQL / SQLite databases need
    this one-time additive upgrade. It never drops or rewrites existing session data.
    """
    engine_key = str(engine.url)
    if engine_key in _session_lock_columns_checked:
        return
    with _session_lock_column_guard:
        if engine_key in _session_lock_columns_checked:
            return
        columns = {col["name"] for col in sa_inspect(engine).get_columns("user_sessions")}
        if "verified_at" not in columns:
            column_type = "TIMESTAMPTZ" if engine.dialect.name == "postgresql" else "TIMESTAMP"
            with engine.begin() as conn:
                conn.execute(text(f"ALTER TABLE user_sessions ADD COLUMN verified_at {column_type}"))
            logger.info("Added user_sessions.verified_at column for Turnstile session lock.")
        _session_lock_columns_checked.add(engine_key)


def mask_email(email: str) -> str:
    """Mask email local-part cleanly for UI acknowledgment without leaking full PII."""
    local, _, domain = email.partition("@")
    if len(local) <= 2:
        masked_local = f"{local[:1]}***"
    else:
        masked_local = f"{local[:2]}***{local[-1:]}"
    return f"{masked_local}@{domain}"


def _open_db_session(settings: Settings) -> Session | None:
    """Return an active SQLAlchemy session if DATABASE_URL is configured and reachable."""
    db_url = settings.DATABASE_URL
    if is_placeholder_database_url(db_url):
        if _is_dev_environment(settings) or settings.ENVIRONMENT.strip().lower() in ("test", "testing"):
            return None
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="DATABASE_URL must be configured in non-development environments.",
        )

    try:
        engine = get_engine()
        Base.metadata.create_all(bind=engine)
        _ensure_session_lock_column(engine)
        factory = get_session_factory()
        return factory()
    except (RuntimeError, SQLAlchemyError) as exc:
        if _is_dev_environment(settings):
            logger.warning("Database unavailable in development; falling back to memory store: %s", exc)
            return None
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication database is unavailable.",
        ) from exc


def _record_audit_log(
    db: Session | None,
    actor_id: UUID | None,
    actor_role: str,
    action: str,
    target_type: str,
    target_id: str,
    summary: str,
) -> None:
    if db is not None:
        try:
            db.add(
                AuditLog(
                    actor_id=actor_id,
                    actor_role=actor_role,
                    action=action,
                    target_type=target_type,
                    target_id=target_id,
                    summary=summary,
                )
            )
            db.commit()
            return
        except SQLAlchemyError as exc:
            db.rollback()
            logger.warning("Failed to persist audit log entry '%s': %s", action, exc)

    with _memory_store.lock:
        _memory_store.audit_events.append(
            {
                "actor_id": str(actor_id) if actor_id else "anonymous",
                "actor_role": actor_role,
                "action": action,
                "target_type": target_type,
                "target_id": target_id,
                "summary": summary,
            }
        )


async def _http_request_json(
    method: Literal["GET", "POST"],
    url: str,
    *,
    form_data: dict[str, str] | None = None,
    json_data: dict[str, Any] | None = None,
    headers: dict[str, str] | None = None,
    timeout_seconds: float = 10.0,
) -> tuple[int, dict[str, Any]]:
    """Perform async HTTP request via httpx when available, else stdlib urllib."""
    if httpx is not None:
        try:
            async with httpx.AsyncClient(timeout=timeout_seconds) as client:
                resp = await client.request(
                    method,
                    url,
                    data=form_data,
                    json=json_data,
                    headers=headers,
                )
                body = resp.json() if resp.content else {}
                return resp.status_code, body
        except httpx.HTTPError as exc:
            raise RuntimeError(str(exc)) from exc

    def _sync_urllib() -> tuple[int, dict[str, Any]]:
        req_headers = dict(headers or {})
        raw_body: bytes | None = None
        if form_data is not None:
            raw_body = urlencode(form_data).encode("utf-8")
            req_headers.setdefault("Content-Type", "application/x-www-form-urlencoded")
        elif json_data is not None:
            raw_body = json.dumps(json_data).encode("utf-8")
            req_headers.setdefault("Content-Type", "application/json")

        req = UrlRequest(url, data=raw_body, headers=req_headers, method=method)
        try:
            with urlopen(req, timeout=timeout_seconds) as resp:
                raw = resp.read().decode("utf-8")
                return resp.status, (json.loads(raw) if raw else {})
        except HTTPError as err:
            raw = err.read().decode("utf-8")
            return err.code, (json.loads(raw) if raw else {})
        except URLError as err:
            raise RuntimeError(str(err.reason)) from err

    return await asyncio.to_thread(_sync_urllib)


async def verify_turnstile_token(token: str, client_ip: str | None = None) -> None:
    """Verify Cloudflare Turnstile challenge server-side before OTP or OAuth issuance."""
    settings = get_settings()
    cleaned = token.strip() if token else ""
    if not cleaned:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cloudflare Turnstile verification token is required.",
        )

    if _has_real_turnstile_secret(settings):
        payload: dict[str, str] = {
            "secret": settings.CLOUDFLARE_TURNSTILE_SECRET_KEY or "",
            "response": cleaned,
        }
        if client_ip:
            payload["remoteip"] = client_ip

        try:
            status_code, body = await _http_request_json(
                "POST",
                settings.CLOUDFLARE_TURNSTILE_VERIFY_URL,
                form_data=payload,
                timeout_seconds=8.0,
            )
        except RuntimeError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Cloudflare Turnstile verification service is unreachable.",
            ) from exc

        if status_code >= 400 or not body.get("success", False):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Cloudflare Turnstile verification failed. Please retry the challenge.",
            )
        return

    if _is_dev_environment(settings):
        return

    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="Cloudflare Turnstile secret key is not configured for this environment.",
    )


def enforce_otp_request_rate_limit(client_ip: str, email: str) -> int:
    """Enforce max 5 OTP requests per 15 minutes per IP and per normalized email."""
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(seconds=OTP_RATE_LIMIT_WINDOW_SECONDS)
    normalized_email = email.strip().lower()
    normalized_ip = (client_ip or "unknown").strip()

    with _memory_store.lock:
        ip_queue = _memory_store.rate_hits_ip[normalized_ip]
        email_queue = _memory_store.rate_hits_email[normalized_email]

        while ip_queue and ip_queue[0] < cutoff:
            ip_queue.popleft()
        while email_queue and email_queue[0] < cutoff:
            email_queue.popleft()

        if (
            len(ip_queue) >= OTP_RATE_LIMIT_MAX_REQUESTS
            or len(email_queue) >= OTP_RATE_LIMIT_MAX_REQUESTS
        ):
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=(
                    "OTP rate limit exceeded: maximum 5 requests per 15 minutes "
                    "per IP address and email."
                ),
            )

        ip_queue.append(now)
        email_queue.append(now)
        used = max(len(ip_queue), len(email_queue))
        return max(0, OTP_RATE_LIMIT_MAX_REQUESTS - used)


def _has_real_email_provider(settings: Settings) -> bool:
    resend_key = settings.RESEND_API_KEY
    has_resend = bool(
        settings.EMAIL_PROVIDER.lower() == "resend"
        and resend_key
        and not resend_key.startswith("re_dummy")
        and settings.EMAIL_FROM_ADDRESS
    )
    has_smtp = bool(
        settings.SMTP_HOST
        and settings.SMTP_HOST != "smtp.example.org"
        and settings.SMTP_USER
        and settings.SMTP_PASSWORD
    )
    return has_resend or has_smtp


async def send_transactional_email(
    recipients: list[str],
    subject: str,
    body: str,
    settings: Settings | None = None,
) -> bool:
    """Send transactional email via Resend or SMTP when configured; log safely in dev sandbox."""
    cfg = settings or get_settings()
    clean_recipients = [r.strip().lower() for r in recipients if r and r.strip()]
    if not clean_recipients:
        return False

    resend_key = cfg.RESEND_API_KEY
    if (
        cfg.EMAIL_PROVIDER.lower() == "resend"
        and resend_key
        and not resend_key.startswith("re_dummy")
        and cfg.EMAIL_FROM_ADDRESS
    ):
        status_code, _ = await _http_request_json(
            "POST",
            "https://api.resend.com/emails",
            headers={"Authorization": f"Bearer {resend_key}"},
            json_data={
                "from": cfg.EMAIL_FROM_ADDRESS,
                "to": clean_recipients,
                "subject": subject,
                "text": body,
            },
            timeout_seconds=10.0,
        )
        if status_code >= 400:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Failed to deliver email via Resend.",
            )
        return True

    if (
        cfg.SMTP_HOST
        and cfg.SMTP_HOST != "smtp.example.org"
        and cfg.SMTP_USER
        and cfg.SMTP_PASSWORD
    ):
        msg = EmailMessage()
        msg["Subject"] = subject
        msg["From"] = cfg.EMAIL_FROM_ADDRESS or cfg.SMTP_USER
        msg["To"] = ", ".join(clean_recipients)
        msg.set_content(body)
        with smtplib.SMTP(cfg.SMTP_HOST, cfg.SMTP_PORT, timeout=10) as smtp:
            smtp.starttls()
            smtp.login(cfg.SMTP_USER, cfg.SMTP_PASSWORD)
            smtp.send_message(msg)
        return True

    if _is_dev_environment(cfg):
        logger.info("Sandbox notification queued for %d recipient(s): %s", len(clean_recipients), subject)
        return False

    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="Transactional email provider is not configured for notification delivery.",
    )


async def _dispatch_otp_email(email: str, otp_code: str, settings: Settings) -> None:
    """Dispatch passwordless OTP email via Resend or SMTP when configured."""
    subject = "RemediateHQ Verification Code (Expires in 10 Minutes)"
    body = (
        f"Your RemediateHQ one-time verification code is: {otp_code}\n\n"
        f"This code expires in {settings.OTP_TTL_MINUTES} minutes and locks after "
        f"{OTP_MAX_FAILED_ATTEMPTS} failed verification attempts.\n\n"
        "If you did not request this login, please ignore this email."
    )
    await send_transactional_email([email], subject, body, settings=settings)


async def create_otp_challenge(
    email: str,
    client_ip: str,
    full_name: str | None = None,
) -> OtpRequestResponse:
    """Create a 6-digit hashed OTP token with 10m TTL and enforce rate limiting."""
    settings = get_settings()
    normalized_email = email.strip().lower()
    remaining = enforce_otp_request_rate_limit(client_ip, normalized_email)

    otp_code = f"{secrets.randbelow(900000) + 100000:06d}"
    code_hash = _hash_otp_code(normalized_email, otp_code, settings)
    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(minutes=settings.OTP_TTL_MINUTES)

    db = _open_db_session(settings)
    if db is not None:
        try:
            # Store pending full_name hint in memory for first-time provisioning if provided
            db.add(
                OtpToken(
                    email=normalized_email,
                    code_hash=code_hash,
                    attempts=0,
                    expires_at=expires_at,
                )
            )
            db.commit()
        except SQLAlchemyError as exc:
            db.rollback()
            if not _is_dev_environment(settings):
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Failed to store OTP challenge.",
                ) from exc
            db.close()
            db = None
        finally:
            if db is not None:
                db.close()

    if db is None:
        with _memory_store.lock:
            _memory_store.otp_tokens[normalized_email].append(
                _MemoryOtp(
                    id=uuid4(),
                    email=normalized_email,
                    code_hash=code_hash,
                    attempts=0,
                    expires_at=expires_at,
                    used_at=None,
                    created_at=now,
                )
            )

    if full_name and full_name.strip():
        # Cache optional display name hint until OTP verification succeeds
        with _memory_store.lock:
            _memory_store.pending_full_names[normalized_email] = full_name.strip()

    await _dispatch_otp_email(normalized_email, otp_code, settings)

    dev_preview = (
        otp_code
        if _is_dev_environment(settings) and not _has_real_email_provider(settings)
        else None
    )

    return OtpRequestResponse(
        status="otp_sent",
        masked_email=mask_email(normalized_email),
        expires_in_seconds=settings.OTP_TTL_MINUTES * 60,
        rate_limit_remaining=remaining,
        message="If the address is valid, a 6-digit verification passcode has been sent.",
        dev_otp_preview=dev_preview,
    )


def verify_otp_challenge(email: str, otp_code: str) -> None:
    """Verify a 6-digit OTP token, enforcing 10m TTL and 3-attempt lockout."""
    settings = get_settings()
    normalized_email = email.strip().lower()
    expected_hash = _hash_otp_code(normalized_email, otp_code, settings)
    now = datetime.now(timezone.utc)

    db = _open_db_session(settings)
    if db is not None:
        try:
            stmt = (
                select(OtpToken)
                .where(OtpToken.email == normalized_email, OtpToken.used_at.is_(None))
                .order_by(OtpToken.created_at.desc())
                .limit(1)
            )
            token_row = db.execute(stmt).scalar_one_or_none()
            if token_row is None:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="No active OTP challenge found. Request a new passcode.",
                )

            token_expires = token_row.expires_at
            if token_expires.tzinfo is None:
                token_expires = token_expires.replace(tzinfo=timezone.utc)

            if now >= token_expires:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="OTP passcode has expired. Request a new code.",
                )

            if token_row.attempts >= OTP_MAX_FAILED_ATTEMPTS:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="OTP token locked after 3 failed verification attempts. Request a new code.",
                )

            if not hmac.compare_digest(expected_hash, token_row.code_hash):
                token_row.attempts += 1
                db.commit()
                if token_row.attempts >= OTP_MAX_FAILED_ATTEMPTS:
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail="OTP token locked after 3 failed verification attempts. Request a new code.",
                    )
                remaining_attempts = OTP_MAX_FAILED_ATTEMPTS - token_row.attempts
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail=f"Invalid OTP code. {remaining_attempts} attempt(s) remaining before lockout.",
                )

            token_row.used_at = now
            db.commit()
            return
        except SQLAlchemyError as exc:
            db.rollback()
            if not _is_dev_environment(settings):
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="OTP verification error.",
                ) from exc
        finally:
            db.close()

    with _memory_store.lock:
        candidates = [
            item
            for item in _memory_store.otp_tokens.get(normalized_email, [])
            if item.used_at is None
        ]
        if not candidates:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="No active OTP challenge found. Request a new passcode.",
            )

        token_row = candidates[-1]
        if now >= token_row.expires_at:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="OTP passcode has expired. Request a new code.",
            )

        if token_row.attempts >= OTP_MAX_FAILED_ATTEMPTS:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="OTP token locked after 3 failed verification attempts. Request a new code.",
            )

        if not hmac.compare_digest(expected_hash, token_row.code_hash):
            token_row.attempts += 1
            if token_row.attempts >= OTP_MAX_FAILED_ATTEMPTS:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="OTP token locked after 3 failed verification attempts. Request a new code.",
                )
            remaining_attempts = OTP_MAX_FAILED_ATTEMPTS - token_row.attempts
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail=f"Invalid OTP code. {remaining_attempts} attempt(s) remaining before lockout.",
            )

        token_row.used_at = now


def _resolve_or_provision_user(
    email: str,
    full_name: str | None = None,
    default_role: str = "CONTROL_OWNER",
) -> AuthenticatedUserRead:
    settings = get_settings()
    normalized_email = email.strip().lower()
    with _memory_store.lock:
        hinted_name = _memory_store.pending_full_names.pop(normalized_email, None)
    resolved_name = full_name or hinted_name
    fallback_name = (
        resolved_name.strip()
        if resolved_name and resolved_name.strip()
        else normalized_email.split("@")[0].replace(".", " ").title()
    )

    db = _open_db_session(settings)
    if db is not None:
        try:
            user = db.execute(select(User).where(User.email == normalized_email)).scalar_one_or_none()
            if user is None:
                user = User(
                    email=normalized_email,
                    full_name=fallback_name,
                    role=default_role,
                    is_active=True,
                )
                db.add(user)
                db.commit()
                db.refresh(user)
            elif not user.is_active:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Account is inactive. Contact an administrator.",
                )

            return AuthenticatedUserRead.model_validate(user)
        except SQLAlchemyError as exc:
            db.rollback()
            if not _is_dev_environment(settings):
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="User lookup failed.",
                ) from exc
        finally:
            db.close()

    with _memory_store.lock:
        mem_user = _memory_store.users_by_email.get(normalized_email)
        if mem_user is None:
            user_id = uuid4()
            mem_user = _MemoryUser(
                id=user_id,
                email=normalized_email,
                full_name=fallback_name,
                role=default_role,
                domain_specialty=None,
                is_active=True,
                created_at=datetime.now(timezone.utc),
            )
            _memory_store.users_by_email[normalized_email] = mem_user
            _memory_store.users_by_id[user_id] = mem_user
        elif not mem_user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Account is inactive. Contact an administrator.",
            )

        return AuthenticatedUserRead(
            id=mem_user.id,
            email=mem_user.email,
            full_name=mem_user.full_name,
            role=mem_user.role,  # type: ignore[arg-type]
            domain_specialty=mem_user.domain_specialty,
        )


def create_user_session(
    email: str,
    auth_provider: AuthProvider,
    full_name: str | None = None,
) -> tuple[str, SessionInfoResponse]:
    """Create a strict non-sliding session (24h Standard User vs. 12h Admin/Super-Admin)."""
    settings = get_settings()
    _require_non_dev_session_secret(settings)
    user = _resolve_or_provision_user(email=email, full_name=full_name)
    now = datetime.now(timezone.utc)
    expires_at = compute_session_expiry(user.role, now)
    ttl_policy_hours = (
        settings.ADMIN_SESSION_TTL_HOURS
        if user.role in PRIVILEGED_ROLES
        else settings.USER_SESSION_TTL_HOURS
    )

    raw_token = secrets.token_urlsafe(48)
    token_hash = _hash_session_token(raw_token)
    session_id = uuid4()

    db = _open_db_session(settings)
    if db is not None:
        try:
            db_session = UserSession(
                id=session_id,
                user_id=user.id,
                token_hash=token_hash,
                auth_provider=auth_provider,
                created_at=now,
                expires_at=expires_at,
                verified_at=now,
            )
            db.add(db_session)
            db.commit()
            _record_audit_log(
                db=db,
                actor_id=user.id,
                actor_role=user.role,
                action="AUTH_SESSION_CREATED",
                target_type="user_session",
                target_id=str(session_id)[:40],
                summary=f"Issued non-sliding {ttl_policy_hours}h session via {auth_provider}.",
            )
        except SQLAlchemyError as exc:
            db.rollback()
            if not _is_dev_environment(settings):
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Unable to create user session.",
                ) from exc
            db.close()
            db = None
        finally:
            if db is not None:
                db.close()

    if db is None:
        with _memory_store.lock:
            _memory_store.sessions_by_hash[token_hash] = _MemorySession(
                id=session_id,
                user_id=user.id,
                token_hash=token_hash,
                auth_provider=auth_provider,
                created_at=now,
                expires_at=expires_at,
                revoked_at=None,
                verified_at=now,
            )
        _record_audit_log(
            db=None,
            actor_id=user.id,
            actor_role=user.role,
            action="AUTH_SESSION_CREATED",
            target_type="user_session",
            target_id=str(session_id)[:40],
            summary=f"Issued non-sliding {ttl_policy_hours}h session via {auth_provider}.",
        )

    remaining_seconds = max(0, int((expires_at - now).total_seconds()))
    lock_at = compute_session_lock_at(user.role, now, expires_at)
    return raw_token, SessionInfoResponse(
        session_id=session_id,
        user=user,
        auth_provider=auth_provider,
        created_at=now,
        expires_at=expires_at,
        ttl_policy_hours=ttl_policy_hours,
        remaining_seconds=remaining_seconds,
        is_non_sliding=True,
        lock_policy_minutes=session_lock_minutes(user.role),
        lock_at=lock_at,
        lock_remaining_seconds=max(0, int((lock_at - now).total_seconds())),
        is_locked=False,
    )


SESSION_LOCKED_DETAIL = (
    "Session locked: Cloudflare Turnstile re-verification required to resume this session."
)


def _apply_session_lock(
    info: SessionInfoResponse,
    verified_at: datetime | None,
    now: datetime,
    *,
    allow_locked: bool,
) -> SessionInfoResponse:
    """Attach Turnstile lock state; raise 423 when locked unless the caller allows it."""
    base = verified_at or info.created_at
    lock_at = compute_session_lock_at(info.user.role, base, info.expires_at)
    is_locked = now >= lock_at
    if is_locked and not allow_locked:
        raise HTTPException(
            status_code=status.HTTP_423_LOCKED,
            detail=SESSION_LOCKED_DETAIL,
            headers={"X-RHQ-Session-State": "locked"},
        )
    return info.model_copy(
        update={
            "lock_policy_minutes": session_lock_minutes(info.user.role),
            "lock_at": lock_at,
            "lock_remaining_seconds": max(0, int((lock_at - now).total_seconds())),
            "is_locked": is_locked,
        }
    )


def _effective_session_expiry(
    created_at: datetime,
    expires_at: datetime,
    role: str,
    settings: Settings,
) -> datetime:
    """Return the strict non-sliding expiry for a session under the user's CURRENT role.

    A session's stored `expires_at` is stamped at sign-in. If the user's role later
    becomes privileged (ADMIN / SUPER_ADMIN) without the session being revoked, the
    stored 24h expiry would let that session outlive the 12h strict policy and the
    UI would show e.g. "23h left" beside a "12h policy" badge. Clamp to
    `created_at + role TTL` so remaining time can never exceed the role's policy.
    """
    if created_at.tzinfo is None:
        created_at = created_at.replace(tzinfo=timezone.utc)
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    ttl_hours = (
        settings.ADMIN_SESSION_TTL_HOURS
        if role in PRIVILEGED_ROLES
        else settings.USER_SESSION_TTL_HOURS
    )
    return min(expires_at, created_at + timedelta(hours=ttl_hours))


def validate_session_token(
    raw_token: str | None,
    *,
    allow_locked: bool = False,
) -> SessionInfoResponse:
    """Validate an active non-sliding session without extending `expires_at`.

    Raises 401 when missing/revoked/expired and 423 when the Turnstile lock window has
    elapsed (unless `allow_locked=True`, used by session read, resume, and logout).
    """
    if not raw_token or not raw_token.strip():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. No active session token.",
        )

    settings = get_settings()
    _require_non_dev_session_secret(settings)
    token_hash = _hash_session_token(raw_token.strip())
    now = datetime.now(timezone.utc)

    db = _open_db_session(settings)
    if db is not None:
        try:
            row = db.execute(
                select(UserSession, User)
                .join(User, User.id == UserSession.user_id)
                .where(UserSession.token_hash == token_hash)
            ).first()

            if row is None:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Invalid or unknown session token.",
                )

            sess, user = row
            if sess.revoked_at is not None:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Session has been revoked. Please sign in again.",
                )

            expires_at = _effective_session_expiry(
                sess.created_at, sess.expires_at, user.role, settings
            )

            if now >= expires_at:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Session Expired (non-sliding TTL reached). Please sign in again.",
                )

            if not user.is_active:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="User account is disabled.",
                )

            ttl_policy_hours = (
                settings.ADMIN_SESSION_TTL_HOURS
                if user.role in PRIVILEGED_ROLES
                else settings.USER_SESSION_TTL_HOURS
            )
            remaining_seconds = max(0, int((expires_at - now).total_seconds()))
            info = SessionInfoResponse(
                session_id=sess.id,
                user=AuthenticatedUserRead.model_validate(user),
                auth_provider=sess.auth_provider,  # type: ignore[arg-type]
                created_at=sess.created_at,
                expires_at=expires_at,
                ttl_policy_hours=ttl_policy_hours,
                remaining_seconds=remaining_seconds,
                is_non_sliding=True,
            )
            return _apply_session_lock(info, sess.verified_at, now, allow_locked=allow_locked)
        except SQLAlchemyError as exc:
            if not _is_dev_environment(settings):
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Session validation failed.",
                ) from exc
        finally:
            db.close()

    with _memory_store.lock:
        mem_sess = _memory_store.sessions_by_hash.get(token_hash)
        if mem_sess is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or unknown session token.",
            )
        if mem_sess.revoked_at is not None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Session has been revoked. Please sign in again.",
            )
        mem_user = _memory_store.users_by_id.get(mem_sess.user_id)
        if mem_user is None or not mem_user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="User account is inactive or unavailable.",
            )
        effective_expires_at = _effective_session_expiry(
            mem_sess.created_at, mem_sess.expires_at, mem_user.role, settings
        )
        if now >= effective_expires_at:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Session Expired (non-sliding TTL reached). Please sign in again.",
            )

        ttl_policy_hours = (
            settings.ADMIN_SESSION_TTL_HOURS
            if mem_user.role in PRIVILEGED_ROLES
            else settings.USER_SESSION_TTL_HOURS
        )
        remaining_seconds = max(0, int((effective_expires_at - now).total_seconds()))
        mem_info = SessionInfoResponse(
            session_id=mem_sess.id,
            user=AuthenticatedUserRead(
                id=mem_user.id,
                email=mem_user.email,
                full_name=mem_user.full_name,
                role=mem_user.role,  # type: ignore[arg-type]
                domain_specialty=mem_user.domain_specialty,
            ),
            auth_provider=mem_sess.auth_provider,  # type: ignore[arg-type]
            created_at=mem_sess.created_at,
            expires_at=effective_expires_at,
            ttl_policy_hours=ttl_policy_hours,
            remaining_seconds=remaining_seconds,
            is_non_sliding=True,
        )
        mem_verified_at = mem_sess.verified_at
    return _apply_session_lock(mem_info, mem_verified_at, now, allow_locked=allow_locked)


async def resume_locked_session(
    raw_token: str | None,
    turnstile_token: str,
    client_ip: str | None = None,
) -> SessionInfoResponse:
    """Resume THIS session after a fresh Cloudflare Turnstile check.

    Only resets the lock window (`verified_at = now`). The absolute non-sliding expiry
    (24h standard / 12h privileged) is never extended, and revoked/expired sessions
    still return 401 so they must sign in again.
    """
    active = validate_session_token(raw_token, allow_locked=True)
    await verify_turnstile_token(turnstile_token, client_ip=client_ip)

    settings = get_settings()
    token_hash = _hash_session_token((raw_token or "").strip())
    now = datetime.now(timezone.utc)
    summary = (
        f"Session resumed after Cloudflare Turnstile re-verification "
        f"({session_lock_minutes(active.user.role)}m lock window; absolute expiry unchanged)."
    )

    db = _open_db_session(settings)
    if db is not None:
        try:
            result = db.execute(
                update(UserSession)
                .where(UserSession.token_hash == token_hash, UserSession.revoked_at.is_(None))
                .values(verified_at=now)
            )
            db.commit()
            if int(result.rowcount or 0) == 0:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Session has been revoked. Please sign in again.",
                )
            _record_audit_log(
                db=db,
                actor_id=active.user.id,
                actor_role=active.user.role,
                action="AUTH_SESSION_RESUMED",
                target_type="user_session",
                target_id=str(active.session_id)[:40],
                summary=summary,
            )
            return validate_session_token(raw_token)
        except SQLAlchemyError as exc:
            db.rollback()
            if not _is_dev_environment(settings):
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Failed to resume session.",
                ) from exc
        finally:
            db.close()

    with _memory_store.lock:
        mem_sess = _memory_store.sessions_by_hash.get(token_hash)
        if mem_sess is None or mem_sess.revoked_at is not None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Session has been revoked. Please sign in again.",
            )
        mem_sess.verified_at = now
    _record_audit_log(
        db=None,
        actor_id=active.user.id,
        actor_role=active.user.role,
        action="AUTH_SESSION_RESUMED",
        target_type="user_session",
        target_id=str(active.session_id)[:40],
        summary=summary,
    )
    return validate_session_token(raw_token)


def revoke_session_token(raw_token: str | None) -> tuple[UUID, datetime]:
    """Revoke the active session immediately and record an immutable logout audit entry."""
    active_session = validate_session_token(raw_token, allow_locked=True)
    settings = get_settings()
    token_hash = _hash_session_token((raw_token or "").strip())
    now = datetime.now(timezone.utc)

    db = _open_db_session(settings)
    if db is not None:
        try:
            db.execute(
                update(UserSession)
                .where(UserSession.token_hash == token_hash, UserSession.revoked_at.is_(None))
                .values(revoked_at=now)
            )
            db.commit()
            _record_audit_log(
                db=db,
                actor_id=active_session.user.id,
                actor_role=active_session.user.role,
                action="AUTH_SESSION_LOGOUT",
                target_type="user_session",
                target_id=str(active_session.session_id)[:40],
                summary="User session terminated explicitly via /auth/logout.",
            )
            return active_session.session_id, now
        except SQLAlchemyError as exc:
            db.rollback()
            if not _is_dev_environment(settings):
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Failed to revoke session.",
                ) from exc
        finally:
            db.close()

    with _memory_store.lock:
        mem_sess = _memory_store.sessions_by_hash.get(token_hash)
        if mem_sess is not None:
            mem_sess.revoked_at = now
    _record_audit_log(
        db=None,
        actor_id=active_session.user.id,
        actor_role=active_session.user.role,
        action="AUTH_SESSION_LOGOUT",
        target_type="user_session",
        target_id=str(active_session.session_id)[:40],
        summary="User session terminated explicitly via /auth/logout.",
    )
    return active_session.session_id, now


def revoke_all_user_sessions(user_id: UUID) -> int:
    """Revoke all active sessions for a user (used when elevating to ADMIN/SUPER_ADMIN)."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    revoked_count = 0

    db = _open_db_session(settings)
    if db is not None:
        try:
            result = db.execute(
                update(UserSession)
                .where(UserSession.user_id == user_id, UserSession.revoked_at.is_(None))
                .values(revoked_at=now)
            )
            db.commit()
            revoked_count = int(result.rowcount or 0)
            return revoked_count
        except SQLAlchemyError:
            db.rollback()
        finally:
            db.close()

    with _memory_store.lock:
        for sess in _memory_store.sessions_by_hash.values():
            if sess.user_id == user_id and sess.revoked_at is None:
                sess.revoked_at = now
                revoked_count += 1
    return revoked_count


def set_session_cookie(response: Response, raw_token: str, remaining_seconds: int) -> None:
    """Attach HttpOnly, Secure (non-dev), SameSite=Lax non-sliding session cookie."""
    settings = get_settings()
    response.set_cookie(
        key=settings.SESSION_COOKIE_NAME,
        value=raw_token,
        max_age=max(1, remaining_seconds),
        httponly=True,
        secure=not _is_dev_environment(settings),
        samesite="lax",
        path="/",
    )


def clear_session_cookie(response: Response) -> None:
    """Expire the session cookie cleanly on logout."""
    settings = get_settings()
    response.delete_cookie(
        key=settings.SESSION_COOKIE_NAME,
        httponly=True,
        secure=not _is_dev_environment(settings),
        samesite="lax",
        path="/",
    )


def build_oauth_authorization_redirect(
    provider: Literal["google", "microsoft"],
) -> OAuthInitResponse:
    """Generate Authorization Code + PKCE S256 URL for Google or Microsoft Entra ID."""
    settings = get_settings()
    code_verifier = secrets.token_urlsafe(64)
    digest = hashlib.sha256(code_verifier.encode("ascii")).digest()
    code_challenge = base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")
    state = secrets.token_urlsafe(32)
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=10)

    if provider == "google":
        if not _is_google_oauth_configured(settings, require_secret=not _is_dev_environment(settings)):
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Google OAuth is not configured. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URI.",
            )
        auth_base = "https://accounts.google.com/o/oauth2/v2/auth"
        params = {
            "client_id": settings.GOOGLE_CLIENT_ID or "",
            "redirect_uri": settings.GOOGLE_REDIRECT_URI or "",
            "response_type": "code",
            "scope": "openid email profile",
            "state": state,
            "code_challenge": code_challenge,
            "code_challenge_method": "S256",
            "access_type": "online",
            "prompt": "select_account",
        }
    else:
        if not _is_microsoft_oauth_configured(settings, require_secret=not _is_dev_environment(settings)):
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Microsoft Entra ID OAuth is not configured. Set MICROSOFT_CLIENT_ID, MICROSOFT_CLIENT_SECRET, and MICROSOFT_REDIRECT_URI.",
            )
        tenant = settings.MICROSOFT_TENANT_ID or "common"
        auth_base = f"https://login.microsoftonline.com/{tenant}/oauth2/v2.0/authorize"
        params = {
            "client_id": settings.MICROSOFT_CLIENT_ID or "",
            "redirect_uri": settings.MICROSOFT_REDIRECT_URI or "",
            "response_type": "code",
            "scope": "openid email profile User.Read",
            "state": state,
            "code_challenge": code_challenge,
            "code_challenge_method": "S256",
            "response_mode": "query",
        }

    with _memory_store.lock:
        _memory_store.oauth_states[state] = _OAuthStateRecord(
            state=state,
            provider=provider,
            code_verifier=code_verifier,
            expires_at=expires_at,
        )

    return OAuthInitResponse(
        provider=provider,
        authorization_url=f"{auth_base}?{urlencode(params)}",
        state=state,
        code_challenge_method="S256",
    )


async def exchange_oauth_callback(
    provider: Literal["google", "microsoft"],
    code: str,
    state: str,
    cookie_state: str | None,
) -> tuple[str, SessionInfoResponse]:
    """Validate PKCE state, exchange OAuth code for verified email, and issue session."""
    settings = get_settings()
    if not state or not cookie_state or not hmac.compare_digest(state, cookie_state):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="OAuth state validation failed.",
        )

    with _memory_store.lock:
        record = _memory_store.oauth_states.pop(state, None)

    now = datetime.now(timezone.utc)
    if record is None or record.provider != provider or now >= record.expires_at:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="OAuth state is invalid or expired.",
        )

    if provider == "google":
        if not _is_google_oauth_configured(settings):
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Google OAuth credentials are incomplete or use placeholders.",
            )
        token_status, token_body = await _http_request_json(
            "POST",
            "https://oauth2.googleapis.com/token",
            form_data={
                "client_id": settings.GOOGLE_CLIENT_ID,
                "client_secret": settings.GOOGLE_CLIENT_SECRET,
                "code": code,
                "code_verifier": record.code_verifier,
                "redirect_uri": settings.GOOGLE_REDIRECT_URI,
                "grant_type": "authorization_code",
            },
        )
        if token_status >= 400:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Google OAuth token exchange failed.",
            )
        access_token = token_body.get("access_token")
        profile_status, profile = await _http_request_json(
            "GET",
            "https://openidconnect.googleapis.com/v1/userinfo",
            headers={"Authorization": f"Bearer {access_token}"},
        )
        if profile_status >= 400:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Failed to retrieve verified Google profile.",
            )
        email = profile.get("email")
        if not email or not profile.get("email_verified", False):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Google account email is missing or unverified.",
            )
        full_name = profile.get("name")
        return create_user_session(email=email, auth_provider="GOOGLE", full_name=full_name)

    # Microsoft Entra ID
    if not _is_microsoft_oauth_configured(settings):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Microsoft Entra ID OAuth credentials are incomplete or use placeholders.",
        )
    tenant = settings.MICROSOFT_TENANT_ID or "common"
    token_status, token_body = await _http_request_json(
        "POST",
        f"https://login.microsoftonline.com/{tenant}/oauth2/v2.0/token",
        form_data={
            "client_id": settings.MICROSOFT_CLIENT_ID,
            "client_secret": settings.MICROSOFT_CLIENT_SECRET,
            "code": code,
            "code_verifier": record.code_verifier,
            "redirect_uri": settings.MICROSOFT_REDIRECT_URI,
            "grant_type": "authorization_code",
        },
    )
    if token_status >= 400:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Microsoft Entra ID token exchange failed.",
        )
    access_token = token_body.get("access_token")
    profile_status, profile = await _http_request_json(
        "GET",
        "https://graph.microsoft.com/v1.0/me",
        headers={"Authorization": f"Bearer {access_token}"},
    )
    if profile_status >= 400:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Failed to retrieve Microsoft Entra ID profile.",
        )
    email = profile.get("mail") or profile.get("userPrincipalName")
    if not email:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Microsoft account did not return an email address.",
        )
    full_name = profile.get("displayName")
    return create_user_session(email=email, auth_provider="MICROSOFT", full_name=full_name)


def invite_or_update_standard_user(
    email: str,
    full_name: str,
    role: Literal["CONTROL_OWNER", "EVIDENCE_REVIEWER", "READ_ONLY_AUDITOR"],
    domain_specialty: str | None = None,
) -> UserSummary:
    """Invite or update a standard GRC user (Admin Console cannot assign ADMIN/SUPER_ADMIN)."""
    settings = get_settings()
    normalized_email = email.strip().lower()
    cleaned_name = full_name.strip()
    cleaned_specialty = domain_specialty.strip() if domain_specialty and domain_specialty.strip() else None

    db = _open_db_session(settings)
    if db is not None:
        try:
            existing = db.execute(select(User).where(User.email == normalized_email)).scalar_one_or_none()
            if existing is None:
                existing = User(
                    email=normalized_email,
                    full_name=cleaned_name,
                    role=role,
                    domain_specialty=cleaned_specialty,
                    is_active=True,
                )
                db.add(existing)
            else:
                if existing.role in PRIVILEGED_ROLES:
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail="Only SUPER_ADMIN may modify ADMIN or SUPER_ADMIN accounts.",
                    )
                existing.full_name = cleaned_name
                existing.role = role
                existing.domain_specialty = cleaned_specialty
            db.commit()
            db.refresh(existing)
            return UserSummary(
                id=existing.id,
                email=existing.email,
                full_name=existing.full_name,
                role=existing.role,  # type: ignore[arg-type]
                domain_specialty=existing.domain_specialty,
            )
        except SQLAlchemyError as exc:
            db.rollback()
            if not _is_dev_environment(settings):
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Failed to persist user invitation.",
                ) from exc
        finally:
            db.close()

    with _memory_store.lock:
        mem_user = _memory_store.users_by_email.get(normalized_email)
        if mem_user is None:
            uid = uuid5(NAMESPACE_DNS, f"paybridge-ng:{normalized_email}")
            mem_user = _MemoryUser(
                id=uid,
                email=normalized_email,
                full_name=cleaned_name,
                role=role,
                domain_specialty=cleaned_specialty,
                is_active=True,
                created_at=datetime.now(timezone.utc),
            )
            _memory_store.users_by_email[normalized_email] = mem_user
            _memory_store.users_by_id[uid] = mem_user
        else:
            if mem_user.role in PRIVILEGED_ROLES:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Only SUPER_ADMIN may modify ADMIN or SUPER_ADMIN accounts.",
                )
            mem_user.full_name = cleaned_name
            mem_user.role = role
            mem_user.domain_specialty = cleaned_specialty

        return UserSummary(
            id=mem_user.id,
            email=mem_user.email,
            full_name=mem_user.full_name,
            role=mem_user.role,  # type: ignore[arg-type]
            domain_specialty=mem_user.domain_specialty,
        )


def update_user_role_super_admin(
    target_user_id: UUID,
    new_role: UserRole,
    domain_specialty: str | None = None,
) -> tuple[UserSummary, int]:
    """Update any user role and immediately revoke existing sessions upon elevation/change."""
    settings = get_settings()
    cleaned_specialty = domain_specialty.strip() if domain_specialty and domain_specialty.strip() else None
    updated_summary: UserSummary | None = None

    db = _open_db_session(settings)
    if db is not None:
        try:
            user = db.execute(select(User).where(User.id == target_user_id)).scalar_one_or_none()
            if user is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target user not found.")
            user.role = new_role
            if cleaned_specialty is not None:
                user.domain_specialty = cleaned_specialty
            db.commit()
            db.refresh(user)
            updated_summary = UserSummary(
                id=user.id,
                email=user.email,
                full_name=user.full_name,
                role=user.role,  # type: ignore[arg-type]
                domain_specialty=user.domain_specialty,
            )
        except SQLAlchemyError as exc:
            db.rollback()
            if not _is_dev_environment(settings):
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Failed to update user role.",
                ) from exc
        finally:
            db.close()

    if updated_summary is None:
        with _memory_store.lock:
            mem_user = _memory_store.users_by_id.get(target_user_id)
            if mem_user is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target user not found.")
            mem_user.role = new_role
            if cleaned_specialty is not None:
                mem_user.domain_specialty = cleaned_specialty
            updated_summary = UserSummary(
                id=mem_user.id,
                email=mem_user.email,
                full_name=mem_user.full_name,
                role=mem_user.role,  # type: ignore[arg-type]
                domain_specialty=mem_user.domain_specialty,
            )

    # Terminate prior 24h sessions immediately whenever role is promoted or changed
    revoked_count = revoke_all_user_sessions(target_user_id)
    return updated_summary, revoked_count


def list_all_sessions() -> list[ActiveSessionRead]:
    """List server-side sessions for Super-Admin monitoring & kill-switch control."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    db = _open_db_session(settings)
    if db is not None:
        try:
            rows = db.execute(
                select(UserSession, User)
                .join(User, User.id == UserSession.user_id)
                .order_by(UserSession.created_at.desc())
            ).all()
            result: list[ActiveSessionRead] = []
            for sess, user in rows:
                effective_exp = _effective_session_expiry(
                    sess.created_at, sess.expires_at, user.role, settings
                )
                ttl_hours = (
                    settings.ADMIN_SESSION_TTL_HOURS
                    if user.role in PRIVILEGED_ROLES
                    else settings.USER_SESSION_TTL_HOURS
                )
                is_inactive = sess.revoked_at is not None or now >= effective_exp
                rem = 0 if is_inactive else max(0, int((effective_exp - now).total_seconds()))
                lock_at = compute_session_lock_at(
                    user.role, sess.verified_at or sess.created_at, effective_exp
                )
                lock_rem = 0 if is_inactive else max(0, int((lock_at - now).total_seconds()))
                is_locked = (not is_inactive) and (now >= lock_at)
                result.append(
                    ActiveSessionRead(
                        session_id=sess.id,
                        user_id=user.id,
                        user_email=user.email,
                        user_name=user.full_name,
                        user_role=user.role,  # type: ignore[arg-type]
                        auth_provider=sess.auth_provider,  # type: ignore[arg-type]
                        created_at=sess.created_at,
                        expires_at=effective_exp,
                        ttl_policy_hours=ttl_hours,
                        remaining_seconds=rem,
                        is_revoked=is_inactive,
                        revoked_at=sess.revoked_at,
                        lock_policy_minutes=session_lock_minutes(user.role),
                        lock_remaining_seconds=lock_rem,
                        is_locked=is_locked,
                    )
                )
            return result
        except SQLAlchemyError:
            pass
        finally:
            db.close()

    with _memory_store.lock:
        items: list[ActiveSessionRead] = []
        for sess in sorted(_memory_store.sessions_by_hash.values(), key=lambda s: s.created_at, reverse=True):
            user = _memory_store.users_by_id.get(sess.user_id)
            if user is None:
                continue
            effective_exp = _effective_session_expiry(
                sess.created_at, sess.expires_at, user.role, settings
            )
            ttl_hours = (
                settings.ADMIN_SESSION_TTL_HOURS
                if user.role in PRIVILEGED_ROLES
                else settings.USER_SESSION_TTL_HOURS
            )
            is_inactive = sess.revoked_at is not None or now >= effective_exp
            rem = 0 if is_inactive else max(0, int((effective_exp - now).total_seconds()))
            lock_at = compute_session_lock_at(
                user.role, sess.verified_at or sess.created_at, effective_exp
            )
            lock_rem = 0 if is_inactive else max(0, int((lock_at - now).total_seconds()))
            is_locked = (not is_inactive) and (now >= lock_at)
            items.append(
                ActiveSessionRead(
                    session_id=sess.id,
                    user_id=user.id,
                    user_email=user.email,
                    user_name=user.full_name,
                    user_role=user.role,  # type: ignore[arg-type]
                    auth_provider=sess.auth_provider,  # type: ignore[arg-type]
                    created_at=sess.created_at,
                    expires_at=effective_exp,
                    ttl_policy_hours=ttl_hours,
                    remaining_seconds=rem,
                    is_revoked=is_inactive,
                    revoked_at=sess.revoked_at,
                    lock_policy_minutes=session_lock_minutes(user.role),
                    lock_remaining_seconds=lock_rem,
                    is_locked=is_locked,
                )
            )
        return items


def revoke_session_by_id(session_id: UUID) -> ActiveSessionRead:
    """Super-Admin kill-switch terminating a specific active session immediately."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    db = _open_db_session(settings)
    if db is not None:
        try:
            row = db.execute(
                select(UserSession, User)
                .join(User, User.id == UserSession.user_id)
                .where(UserSession.id == session_id)
            ).first()
            if row is not None:
                sess, user = row
                if sess.revoked_at is None:
                    sess.revoked_at = now
                    db.commit()
                ttl_hours = (
                    settings.ADMIN_SESSION_TTL_HOURS
                    if user.role in PRIVILEGED_ROLES
                    else settings.USER_SESSION_TTL_HOURS
                )
                return ActiveSessionRead(
                    session_id=sess.id,
                    user_id=user.id,
                    user_email=user.email,
                    user_name=user.full_name,
                    user_role=user.role,  # type: ignore[arg-type]
                    auth_provider=sess.auth_provider,  # type: ignore[arg-type]
                    created_at=sess.created_at,
                    expires_at=sess.expires_at,
                    ttl_policy_hours=ttl_hours,
                    remaining_seconds=0,
                    is_revoked=True,
                    revoked_at=sess.revoked_at,
                    lock_policy_minutes=session_lock_minutes(user.role),
                    lock_remaining_seconds=0,
                    is_locked=False,
                )
        except SQLAlchemyError:
            db.rollback()
        finally:
            db.close()

    with _memory_store.lock:
        for sess in _memory_store.sessions_by_hash.values():
            if sess.id == session_id:
                if sess.revoked_at is None:
                    sess.revoked_at = now
                user = _memory_store.users_by_id.get(sess.user_id)
                if user is None:
                    break
                ttl_hours = (
                    settings.ADMIN_SESSION_TTL_HOURS
                    if user.role in PRIVILEGED_ROLES
                    else settings.USER_SESSION_TTL_HOURS
                )
                return ActiveSessionRead(
                    session_id=sess.id,
                    user_id=user.id,
                    user_email=user.email,
                    user_name=user.full_name,
                    user_role=user.role,  # type: ignore[arg-type]
                    auth_provider=sess.auth_provider,  # type: ignore[arg-type]
                    created_at=sess.created_at,
                    expires_at=sess.expires_at,
                    ttl_policy_hours=ttl_hours,
                    remaining_seconds=0,
                    is_revoked=True,
                    revoked_at=sess.revoked_at,
                    lock_policy_minutes=session_lock_minutes(user.role),
                    lock_remaining_seconds=0,
                    is_locked=False,
                )

    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target session not found.")


def get_governance_status() -> GovernanceStatusResponse:
    """Return non-secret Turnstile, OAuth, OTP, and session retention posture."""
    settings = get_settings()
    if _has_real_turnstile_secret(settings):
        turnstile_mode: Literal["live_cloudflare", "dev_sandbox", "disabled_missing_key"] = "live_cloudflare"
    elif _is_dev_environment(settings):
        turnstile_mode = "dev_sandbox"
    else:
        turnstile_mode = "disabled_missing_key"

    google_ready = _is_google_oauth_configured(settings)
    microsoft_ready = _is_microsoft_oauth_configured(settings)
    active_count = sum(1 for s in list_all_sessions() if not s.is_revoked)
    secure_flag = "Secure; " if not _is_dev_environment(settings) else ""
    return GovernanceStatusResponse(
        turnstile_mode=turnstile_mode,
        email_otp_ttl_minutes=settings.OTP_TTL_MINUTES,
        email_otp_rate_limit=f"{OTP_RATE_LIMIT_MAX_REQUESTS} requests / 15m per IP & email",
        email_otp_lockout_attempts=OTP_MAX_FAILED_ATTEMPTS,
        google_oauth_configured=google_ready,
        microsoft_oauth_configured=microsoft_ready,
        standard_user_session_ttl_hours=settings.USER_SESSION_TTL_HOURS,
        admin_session_ttl_hours=settings.ADMIN_SESSION_TTL_HOURS,
        standard_user_session_lock_minutes=settings.USER_SESSION_LOCK_MINUTES,
        admin_session_lock_minutes=settings.ADMIN_SESSION_LOCK_MINUTES,
        cookie_flags=f"HttpOnly; {secure_flag}SameSite=Lax (Non-Sliding)",
        active_sessions_count=active_count,
    )
