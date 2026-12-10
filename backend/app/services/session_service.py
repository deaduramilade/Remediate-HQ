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
from urllib.parse import urlencode, urlparse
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
    AccountSettingsUpdatePayload,
    ActiveSessionRead,
    AdminAttendanceEntryRead,
    AdminAttendanceResponse,
    AdminMovementRead,
    AdminPresenceBannerEventRead,
    AdminPresenceMemberRead,
    AdminPresenceOverviewResponse,
    AdminWorkTimeResponse,
    AuditLogRead,
    AuthenticatedUserRead,
    AuthProvider,
    DailyWorkHoursRead,
    GovernanceStatusResponse,
    OtpRequestResponse,
    PresenceEventType,
    PresenceHeartbeatResponse,
    SessionInfoResponse,
    UserRole,
    UserSessionSummaryRead,
    UserSummary,
)

logger = logging.getLogger("remediatehq.auth")

OTP_RATE_LIMIT_MAX_REQUESTS = 5
OTP_RATE_LIMIT_WINDOW_SECONDS = 900  # 15 minutes
OTP_MAX_FAILED_ATTEMPTS = 3
RESTRICTED_RECOVERY_TTL_HOURS = 2
RECOVERY_MAX_FAILED_ATTEMPTS = 5

_DEV_EPHEMERAL_PEPPER = secrets.token_bytes(32)


@dataclass
class _MemoryRecoveryCode:
    id: UUID
    user_id: UUID
    code_hash: str
    used_at: datetime | None
    created_at: datetime


@dataclass
class _MemoryUser:
    id: UUID
    email: str
    full_name: str
    role: str
    domain_specialty: str | None
    is_active: bool
    created_at: datetime
    sound_enabled: bool = True
    email_login_alerts: bool = True
    email_task_alerts: bool = True
    admin_presence_banners: bool = True
    requires_passkey_enrollment: bool = False
    compromise_locked: bool = False
    compromise_locked_at: datetime | None = None
    compromise_lock_reason: str | None = None
    recovery_breakglass_code_hash: str | None = None
    recovery_breakglass_expires_at: datetime | None = None
    recovery_breakglass_approved_by: UUID | None = None
    is_dpo: bool = False
    is_deleted: bool = False
    privacy_consent_version: str | None = None
    privacy_consent_signed_at: datetime | None = None


CURRENT_PRIVACY_AGREEMENT_VERSION = "v1.0"


def _requires_privacy_consent(email: str, consent_version: str | None) -> bool:
    if email.strip().lower().endswith("@paybridge.ng"):
        return False
    return (consent_version or "").strip() != CURRENT_PRIVACY_AGREEMENT_VERSION


def _db_user_to_read(user: User) -> AuthenticatedUserRead:
    base = AuthenticatedUserRead.model_validate(user)
    return base.model_copy(
        update={
            "is_dpo": bool(getattr(user, "is_dpo", False)),
            "privacy_consent_version": getattr(user, "privacy_consent_version", None),
            "privacy_consent_signed_at": getattr(user, "privacy_consent_signed_at", None),
            "requires_privacy_consent": _requires_privacy_consent(
                user.email, getattr(user, "privacy_consent_version", None)
            ),
        }
    )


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
    last_seen_at: datetime | None = None
    current_route: str | None = None
    current_activity: str | None = None
    worked_seconds: int = 0
    client_ip: str | None = None
    user_agent: str | None = None
    is_restricted_recovery: bool = False
    recovery_step_up_verified: bool = True
    recovery_failed_attempts: int = 0


PAYBRIDGE_SEED_ACCOUNTS: tuple[tuple[str, str, str, str], ...] = (
    ("adaeze.okafor@paybridge.ng", "Adaeze Okafor", "CONTROL_OWNER", "Access Management"),
    ("funke.adeyemi@paybridge.ng", "Funke Adeyemi", "CONTROL_OWNER", "Asset Management"),
    ("chinedu.obi@paybridge.ng", "Chinedu Obi", "CONTROL_OWNER", "Backups"),
    ("musa.danjuma@paybridge.ng", "Musa Danjuma", "CONTROL_OWNER", "Incident Handling"),
    ("ngozi.eze@paybridge.ng", "Ngozi Eze", "CONTROL_OWNER", "Governance"),
    ("tunde.bakare@paybridge.ng", "Tunde Bakare", "EVIDENCE_REVIEWER", "Compliance & Testing"),
    ("kemi.folarin@paybridge.ng", "Kemi Folarin", "READ_ONLY_AUDITOR", "Internal Audit"),
    ("dolapo.johnson@paybridge.ng", "Dolapo Olayimika Johnson", "SUPER_ADMIN", "GRC Operations"),
    ("samuel.okunribido@paybridge.ng", "Samuel Adeoluwa Okunribido", "SUPER_ADMIN", "Platform Governance"),
)
PAYBRIDGE_SEED_EMAILS: frozenset[str] = frozenset(acct[0] for acct in PAYBRIDGE_SEED_ACCOUNTS)


@dataclass
class _MemoryBreakGlassRequest:
    id: UUID
    user_id: UUID
    user_email: str
    user_name: str
    user_role: str
    reason: str | None
    client_ip: str | None
    device_label: str | None
    status: str
    decided_by_id: UUID | None
    decided_by_email: str | None
    decision_note: str | None
    created_at: datetime
    decided_at: datetime | None


class _InMemoryAuthStore:
    """Thread-safe development fallback store when PostgreSQL is not provisioned locally."""

    def __init__(self) -> None:
        self.lock = Lock()
        self.users_by_email: dict[str, _MemoryUser] = {}
        self.users_by_id: dict[UUID, _MemoryUser] = {}
        self.otp_tokens: dict[str, list[_MemoryOtp]] = defaultdict(list)
        self.sessions_by_hash: dict[str, _MemorySession] = {}
        self.rate_hits_ip: dict[str, deque[datetime]] = defaultdict(deque)
        self.rate_hits_email: dict[str, deque[datetime]] = defaultdict(deque)
        self.pending_full_names: dict[str, str] = {}
        self.audit_events: list[dict[str, str]] = []
        self.recovery_codes_by_user: dict[UUID, list[_MemoryRecoveryCode]] = {}
        self.break_glass_requests: list[_MemoryBreakGlassRequest] = []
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
            self.rate_hits_ip.clear()
            self.rate_hits_email.clear()
            self.pending_full_names.clear()
            self.audit_events.clear()
            self.recovery_codes_by_user.clear()
            self.break_glass_requests.clear()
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
                        is_dpo=bool(getattr(u, "is_dpo", False)),
                    )
                    for u in sorted(rows, key=lambda item: item.full_name)
                    if not getattr(u, "is_deleted", False)
                ]
        except SQLAlchemyError:
            pass
        finally:
            db.close()

    with _memory_store.lock:
        users = [
            u for u in _memory_store.users_by_id.values() if u.is_active and not u.is_deleted
        ]
        return [
            UserSummary(
                id=u.id,
                email=u.email,
                full_name=u.full_name,
                role=u.role,  # type: ignore[arg-type]
                domain_specialty=u.domain_specialty,
                is_dpo=bool(u.is_dpo),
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


def resolve_webauthn_rp_id(settings: Settings) -> str:
    """Resolve WebAuthn RP ID from WEBAUTHN_RP_ID or NEXT_PUBLIC_APP_URL hostname."""
    if settings.WEBAUTHN_RP_ID and settings.WEBAUTHN_RP_ID.strip():
        return settings.WEBAUTHN_RP_ID.strip().lower()
    parsed = urlparse((settings.NEXT_PUBLIC_APP_URL or "").strip())
    if parsed.hostname:
        return parsed.hostname.lower()
    if _is_dev_environment(settings):
        return "localhost"
    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="WEBAUTHN_RP_ID or NEXT_PUBLIC_APP_URL must be configured in production.",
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
    if pepper and pepper.strip() and not _is_placeholder_secret(pepper):
        return pepper.strip().encode("utf-8")
    if settings.SESSION_SECRET_KEY and not _is_placeholder_secret(settings.SESSION_SECRET_KEY):
        return hmac.new(
            settings.SESSION_SECRET_KEY.strip().encode("utf-8"),
            b"rhq-otp-pepper-v1",
            hashlib.sha256,
        ).digest()
    if _is_dev_environment(settings):
        return _DEV_EPHEMERAL_PEPPER
    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="SESSION_SECRET_KEY or OTP_PEPPER_SECRET must be configured in non-development environments.",
    )


def _hash_otp_code(email: str, otp_code: str, settings: Settings) -> str:
    pepper = _get_otp_pepper(settings)
    message = f"{email.strip().lower()}:{otp_code.strip()}".encode("utf-8")
    return hmac.new(pepper, message, hashlib.sha256).hexdigest()


def _hash_session_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


WAT_TZ = timezone(timedelta(hours=1))
ONLINE_PRESENCE_WINDOW_SECONDS = 120
MAX_HEARTBEAT_CREDIT_SECONDS = 90
MAX_AWAY_FLUSH_CREDIT_SECONDS = 300

_ROUTE_ACTIVITY_LABELS: dict[str, str] = {
    "/dashboard": "Monitoring Compliance Dashboard",
    "/cases": "Managing Case Submissions",
    "/messages": "Reading & Sending Internal Messages",
    "/controls": "Managing Controls Library",
    "/evidence": "Reviewing Evidence Vault",
    "/testing": "Running Control Effectiveness Tests",
    "/findings": "Triaging Findings & CAPA",
    "/reports": "Generating Assurance Reports",
    "/audit-log": "Inspecting Immutable Audit Log",
    "/dsar": "Reviewing DSAR Data Export Queue",
    "/admin": "Operating Admin Console & Triage",
    "/super-admin": "Managing Super-Admin Governance",
    "/settings": "Configuring Account & Sessions",
    "/login": "Sign-In Gate",
}


def _ensure_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _sanitize_text(raw: str, *, max_len: int) -> str:
    cleaned = "".join(ch for ch in raw if ch.isprintable()).strip()
    cleaned = " ".join(cleaned.split())
    for bad in ("<", ">", "{", "}"):
        cleaned = cleaned.replace(bad, "")
    return cleaned[:max_len]


def _sanitize_display_name(raw_name: str) -> str:
    return _sanitize_text(raw_name, max_len=150)


def summarize_user_agent(user_agent: str | None) -> str:
    """Produce a safe, concise device/browser label without reflecting raw untrusted strings."""
    if not user_agent or not user_agent.strip():
        return "Web Client"
    ua = user_agent.lower()
    if any(token in ua for token in ("curl/", "python", "httpx", "urllib")):
        return "API / CLI Client"

    browser = "Browser"
    if "edg/" in ua or "edge/" in ua:
        browser = "Edge"
    elif "opr/" in ua or "opera" in ua:
        browser = "Opera"
    elif "chrome/" in ua and "chromium" not in ua:
        browser = "Chrome"
    elif "firefox/" in ua:
        browser = "Firefox"
    elif "safari/" in ua:
        browser = "Safari"

    os_label = "Desktop"
    if "iphone" in ua or "ipad" in ua:
        os_label = "iOS"
    elif "android" in ua:
        os_label = "Android"
    elif "windows" in ua:
        os_label = "Windows"
    elif "mac os" in ua or "macintosh" in ua:
        os_label = "macOS"
    elif "linux" in ua:
        os_label = "Linux"

    return f"{browser} on {os_label}"


def sanitize_route_and_activity(
    route: str | None,
    activity: str | None = None,
) -> tuple[str, str]:
    """Normalize portal route & derive a clean activity label."""
    raw_route = (route or "/dashboard").strip().split("?")[0].split("#")[0]
    if not raw_route.startswith("/"):
        raw_route = "/dashboard"
    raw_route = raw_route[:120]

    default_label = _ROUTE_ACTIVITY_LABELS.get(raw_route)
    if default_label is None:
        matched_prefix = next(
            (label for prefix, label in _ROUTE_ACTIVITY_LABELS.items() if raw_route.startswith(f"{prefix}/")),
            None,
        )
        default_label = matched_prefix or "Compliance Workspace"
    if activity and activity.strip():
        cleaned_act = _sanitize_text(activity, max_len=160)
        return raw_route, (cleaned_act or default_label)
    return raw_route, default_label


def _credit_admin_work_delta(
    prev_seen: datetime | None,
    now: datetime,
    role: str,
    *,
    event_type: PresenceEventType = "heartbeat",
    client_elapsed_seconds: int | None = None,
) -> int:
    """Credit bounded work seconds for admins; active user input resets with 0 credit."""
    if role not in PRIVILEGED_ROLES or prev_seen is None:
        return 0
    if event_type == "active_input":
        return 0
    cap = (
        MAX_AWAY_FLUSH_CREDIT_SECONDS
        if event_type in ("away_flush", "tab_close")
        else MAX_HEARTBEAT_CREDIT_SECONDS
    )
    wall_delta = max(0, int((_ensure_utc(now) - _ensure_utc(prev_seen)).total_seconds()))
    if client_elapsed_seconds is not None:
        return min(max(0, int(client_elapsed_seconds)), wall_delta, cap)
    return min(wall_delta, cap)


_schema_columns_checked: set[str] = set()
_schema_column_guard = Lock()


def _ensure_session_lock_column(engine: Any) -> None:
    """Idempotently add missing columns on `users` and `user_sessions` for existing DBs."""
    engine_key = str(engine.url)
    if engine_key in _schema_columns_checked:
        return
    with _schema_column_guard:
        if engine_key in _schema_columns_checked:
            return
        inspector = sa_inspect(engine)
        is_pg = engine.dialect.name == "postgresql"
        ts_type = "TIMESTAMPTZ" if is_pg else "TIMESTAMP"
        bool_true = "BOOLEAN NOT NULL DEFAULT TRUE" if is_pg else "BOOLEAN NOT NULL DEFAULT 1"
        bool_false = "BOOLEAN NOT NULL DEFAULT FALSE" if is_pg else "BOOLEAN NOT NULL DEFAULT 0"

        session_cols = {col["name"] for col in inspector.get_columns("user_sessions")}
        session_additions: list[tuple[str, str]] = [
            ("verified_at", ts_type),
            ("last_seen_at", ts_type),
            ("current_route", "VARCHAR(120)"),
            ("current_activity", "VARCHAR(160)"),
            ("worked_seconds", "INTEGER NOT NULL DEFAULT 0"),
            ("client_ip", "VARCHAR(64)"),
            ("user_agent", "VARCHAR(255)"),
            ("is_restricted_recovery", bool_false),
            ("recovery_step_up_verified", bool_true),
            ("recovery_failed_attempts", "INTEGER NOT NULL DEFAULT 0"),
        ]

        user_cols = {col["name"] for col in inspector.get_columns("users")}
        uuid_type = "UUID" if is_pg else "CHAR(36)"
        user_additions: list[tuple[str, str]] = [
            ("sound_enabled", bool_true),
            ("email_login_alerts", bool_true),
            ("email_task_alerts", bool_true),
            ("admin_presence_banners", bool_true),
            ("requires_passkey_enrollment", bool_false),
            ("compromise_locked", bool_false),
            ("compromise_locked_at", ts_type),
            ("compromise_lock_reason", "VARCHAR(255)"),
            ("recovery_breakglass_code_hash", "VARCHAR(255)"),
            ("recovery_breakglass_expires_at", ts_type),
            ("recovery_breakglass_approved_by", uuid_type),
            ("is_dpo", bool_false),
            ("is_deleted", bool_false),
            ("privacy_consent_version", "VARCHAR(32)"),
            ("privacy_consent_signed_at", ts_type),
        ]

        with engine.begin() as conn:
            for col_name, col_def in session_additions:
                if col_name not in session_cols:
                    conn.execute(text(f"ALTER TABLE user_sessions ADD COLUMN {col_name} {col_def}"))
                    logger.info("Added user_sessions.%s column.", col_name)
            for col_name, col_def in user_additions:
                if col_name not in user_cols:
                    conn.execute(text(f"ALTER TABLE users ADD COLUMN {col_name} {col_def}"))
                    logger.info("Added users.%s column.", col_name)
        _schema_columns_checked.add(engine_key)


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
                "created_at": datetime.now(timezone.utc).isoformat(),
            }
        )


def _safe_parse_json(raw_bytes: bytes | str | None) -> dict[str, Any]:
    """Parse JSON safely without raising JSONDecodeError on plain-text/HTML upstream errors."""
    if not raw_bytes:
        return {}
    text_val = raw_bytes.decode("utf-8", errors="replace") if isinstance(raw_bytes, bytes) else raw_bytes
    text_val = text_val.strip()
    if not text_val:
        return {}
    try:
        parsed = json.loads(text_val)
        return parsed if isinstance(parsed, dict) else {"data": parsed}
    except ValueError:
        return {"message": text_val[:300]}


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
    req_headers = {
        "User-Agent": "RemediateHQ/1.0 (+https://remediatehq.tech)",
        "Accept": "application/json",
    }
    if headers:
        req_headers.update(headers)

    if httpx is not None:
        try:
            async with httpx.AsyncClient(timeout=timeout_seconds) as client:
                resp = await client.request(
                    method,
                    url,
                    data=form_data,
                    json=json_data,
                    headers=req_headers,
                )
                return resp.status_code, _safe_parse_json(resp.content)
        except httpx.HTTPError as exc:
            raise RuntimeError(str(exc)) from exc

    def _sync_urllib() -> tuple[int, dict[str, Any]]:
        urllib_headers = dict(req_headers)
        raw_body: bytes | None = None
        if form_data is not None:
            raw_body = urlencode(form_data).encode("utf-8")
            urllib_headers.setdefault("Content-Type", "application/x-www-form-urlencoded")
        elif json_data is not None:
            raw_body = json.dumps(json_data).encode("utf-8")
            urllib_headers.setdefault("Content-Type", "application/json")

        req = UrlRequest(url, data=raw_body, headers=urllib_headers, method=method)
        try:
            with urlopen(req, timeout=timeout_seconds) as resp:
                return resp.status, _safe_parse_json(resp.read())
        except HTTPError as err:
            return err.code, _safe_parse_json(err.read())
        except (URLError, OSError) as err:
            raise RuntimeError(str(getattr(err, "reason", err))) from err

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
    attachments: list[tuple[str, bytes, str]] | None = None,
) -> bool:
    """Send transactional email (with optional binary attachments) via Resend or SMTP."""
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
        resend_payload: dict[str, object] = {
            "from": cfg.EMAIL_FROM_ADDRESS,
            "to": clean_recipients,
            "subject": subject,
            "text": body,
        }
        if attachments:
            resend_payload["attachments"] = [
                {
                    "filename": fname,
                    "content": base64.b64encode(raw_bytes).decode("ascii"),
                }
                for fname, raw_bytes, _mime in attachments
            ]
        try:
            status_code, resp_body = await _http_request_json(
                "POST",
                "https://api.resend.com/emails",
                headers={"Authorization": f"Bearer {resend_key}"},
                json_data=resend_payload,
                timeout_seconds=15.0,
            )
        except RuntimeError as exc:
            logger.error("Resend API unreachable: %s", exc)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Email delivery service (Resend) is temporarily unreachable. Please retry.",
            ) from exc
        if status_code >= 400:
            upstream_msg = str(resp_body.get("message") or resp_body.get("name") or "").strip()
            logger.error("Resend rejected email (%s): %s", status_code, upstream_msg)
            detail = (
                f"Email delivery rejected by Resend ({status_code}): {upstream_msg}"
                if upstream_msg
                else f"Failed to deliver email via Resend (HTTP {status_code})."
            )
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=detail,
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
        if attachments:
            for fname, raw_bytes, mime_type in attachments:
                maintype, _, subtype = (mime_type or "application/octet-stream").partition("/")
                msg.add_attachment(
                    raw_bytes,
                    maintype=maintype or "application",
                    subtype=subtype or "octet-stream",
                    filename=fname,
                )
        try:
            with smtplib.SMTP(cfg.SMTP_HOST, cfg.SMTP_PORT, timeout=10) as smtp:
                smtp.starttls()
                smtp.login(cfg.SMTP_USER, cfg.SMTP_PASSWORD)
                smtp.send_message(msg)
        except (OSError, smtplib.SMTPException) as exc:
            logger.error("SMTP delivery failed: %s", exc)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Failed to deliver verification email via SMTP. Check SMTP credentials.",
            ) from exc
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


def _mem_user_to_read(mem_user: _MemoryUser) -> AuthenticatedUserRead:
    return AuthenticatedUserRead(
        id=mem_user.id,
        email=mem_user.email,
        full_name=mem_user.full_name,
        role=mem_user.role,  # type: ignore[arg-type]
        domain_specialty=mem_user.domain_specialty,
        sound_enabled=mem_user.sound_enabled,
        email_login_alerts=mem_user.email_login_alerts,
        email_task_alerts=mem_user.email_task_alerts,
        admin_presence_banners=mem_user.admin_presence_banners,
        requires_passkey_enrollment=mem_user.requires_passkey_enrollment,
        compromise_locked=mem_user.compromise_locked,
        compromise_locked_at=mem_user.compromise_locked_at,
        compromise_lock_reason=mem_user.compromise_lock_reason,
        is_dpo=mem_user.is_dpo,
        privacy_consent_version=mem_user.privacy_consent_version,
        privacy_consent_signed_at=mem_user.privacy_consent_signed_at,
        requires_privacy_consent=_requires_privacy_consent(
            mem_user.email, mem_user.privacy_consent_version
        ),
    )


def set_user_passkey_enrollment_required(user_id: UUID, required: bool) -> None:
    """Toggle `requires_passkey_enrollment` across DB and in-memory store."""
    settings = get_settings()
    db = _open_db_session(settings)
    if db is not None:
        try:
            user = db.execute(select(User).where(User.id == user_id)).scalar_one_or_none()
            if user is not None:
                user.requires_passkey_enrollment = required
                db.commit()
        except SQLAlchemyError:
            db.rollback()
        finally:
            db.close()

    with _memory_store.lock:
        mem_user = _memory_store.users_by_id.get(user_id)
        if mem_user is not None:
            mem_user.requires_passkey_enrollment = required


def _resolve_or_provision_user(
    email: str,
    full_name: str | None = None,
    default_role: str = "USER",
) -> tuple[AuthenticatedUserRead, bool]:
    settings = get_settings()
    normalized_email = email.strip().lower()
    with _memory_store.lock:
        hinted_name = _memory_store.pending_full_names.pop(normalized_email, None)
    resolved_name = _sanitize_display_name(full_name or hinted_name or "")
    fallback_name = (
        resolved_name
        if len(resolved_name) >= 2
        else normalized_email.split("@")[0].replace(".", " ").title()
    )

    db = _open_db_session(settings)
    if db is not None:
        try:
            user = db.execute(select(User).where(User.email == normalized_email)).scalar_one_or_none()
            is_new_user = user is None
            if user is None:
                needs_passkey = normalized_email not in PAYBRIDGE_SEED_EMAILS
                user = User(
                    email=normalized_email,
                    full_name=fallback_name,
                    role=default_role,
                    is_active=True,
                    requires_passkey_enrollment=needs_passkey,
                )
                db.add(user)
                db.commit()
                db.refresh(user)
            elif not user.is_active:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Account is inactive. Contact an administrator.",
                )

            return _db_user_to_read(user), is_new_user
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
        is_new_user = mem_user is None
        if mem_user is None:
            user_id = uuid4()
            needs_passkey = normalized_email not in PAYBRIDGE_SEED_EMAILS
            mem_user = _MemoryUser(
                id=user_id,
                email=normalized_email,
                full_name=fallback_name,
                role=default_role,
                domain_specialty=None,
                is_active=True,
                created_at=datetime.now(timezone.utc),
                requires_passkey_enrollment=needs_passkey,
            )
            _memory_store.users_by_email[normalized_email] = mem_user
            _memory_store.users_by_id[user_id] = mem_user
        elif not mem_user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Account is inactive. Contact an administrator.",
            )

        return _mem_user_to_read(mem_user), is_new_user


def create_user_session(
    email: str,
    auth_provider: AuthProvider,
    full_name: str | None = None,
    *,
    client_ip: str | None = None,
    user_agent: str | None = None,
    initial_route: str = "/dashboard",
    is_restricted_recovery: bool = False,
) -> tuple[str, SessionInfoResponse]:
    """Create a strict non-sliding session (24h Standard, 12h Admin, or 2h Restricted Recovery)."""
    settings = get_settings()
    _require_non_dev_session_secret(settings)
    user, is_new_user = _resolve_or_provision_user(email=email, full_name=full_name)
    if user.compromise_locked:
        raise HTTPException(
            status_code=status.HTTP_423_LOCKED,
            detail=(
                "Account locked under automatic compromise protection. "
                "An independent Super-Admin must review and unlock this account."
            ),
            headers={"X-RHQ-Session-State": "compromise_locked"},
        )
    now = datetime.now(timezone.utc)
    base_expires_at = compute_session_expiry(user.role, now)
    if is_restricted_recovery:
        expires_at = min(base_expires_at, now + timedelta(hours=RESTRICTED_RECOVERY_TTL_HOURS))
        ttl_policy_hours = RESTRICTED_RECOVERY_TTL_HOURS
        recovery_step_up_verified = False
    else:
        expires_at = base_expires_at
        ttl_policy_hours = (
            settings.ADMIN_SESSION_TTL_HOURS
            if user.role in PRIVILEGED_ROLES
            else settings.USER_SESSION_TTL_HOURS
        )
        recovery_step_up_verified = True
    route_clean, activity_clean = sanitize_route_and_activity(initial_route)
    clean_ip = (client_ip or "").strip()[:64] or None
    clean_ua = (user_agent or "").strip()[:255] or None

    raw_token = secrets.token_urlsafe(48)
    token_hash = _hash_session_token(raw_token)
    session_id = uuid4()
    auth_event: Literal["sign_in", "sign_up"] = "sign_up" if is_new_user else "sign_in"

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
                last_seen_at=now,
                current_route=route_clean,
                current_activity=activity_clean,
                worked_seconds=0,
                client_ip=clean_ip,
                user_agent=clean_ua,
                is_restricted_recovery=is_restricted_recovery,
                recovery_step_up_verified=recovery_step_up_verified,
                recovery_failed_attempts=0,
            )
            db.add(db_session)
            db.commit()
            _record_audit_log(
                db=db,
                actor_id=user.id,
                actor_role=user.role,
                action="RESTRICTED_RECOVERY_SESSION_STARTED" if is_restricted_recovery else "AUTH_SESSION_CREATED",
                target_type="user_session",
                target_id=str(session_id)[:40],
                summary=(
                    f"Issued non-sliding {ttl_policy_hours}h session via {auth_provider} "
                    f"({'restricted passkey recovery' if is_restricted_recovery else auth_event})."
                ),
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
                last_seen_at=now,
                current_route=route_clean,
                current_activity=activity_clean,
                worked_seconds=0,
                client_ip=clean_ip,
                user_agent=clean_ua,
                is_restricted_recovery=is_restricted_recovery,
                recovery_step_up_verified=recovery_step_up_verified,
                recovery_failed_attempts=0,
            )
        _record_audit_log(
            db=None,
            actor_id=user.id,
            actor_role=user.role,
            action="RESTRICTED_RECOVERY_SESSION_STARTED" if is_restricted_recovery else "AUTH_SESSION_CREATED",
            target_type="user_session",
            target_id=str(session_id)[:40],
            summary=(
                f"Issued non-sliding {ttl_policy_hours}h session via {auth_provider} "
                f"({'restricted passkey recovery' if is_restricted_recovery else auth_event})."
            ),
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
        auth_event=auth_event,
        is_otp_recovery=is_restricted_recovery,
        is_restricted_recovery=is_restricted_recovery,
        recovery_step_up_verified=recovery_step_up_verified,
        requires_recovery_step_up=is_restricted_recovery and not recovery_step_up_verified,
        recovery_failed_attempts=0,
        recovery_max_attempts=RECOVERY_MAX_FAILED_ATTEMPTS,
    )


async def dispatch_auth_activity_email(
    session_info: SessionInfoResponse,
    *,
    client_ip: str | None = None,
    user_agent: str | None = None,
    recovery_mode: bool = False,
) -> Literal["sent", "queued_sandbox", "skipped_by_preference", "failed"]:
    """Send welcome (sign_up), OTP recovery alert, or security login alert email."""
    if not recovery_mode and session_info.auth_event == "sign_in" and not session_info.user.email_login_alerts:
        return "skipped_by_preference"

    settings = get_settings()
    wat_stamp = session_info.created_at.astimezone(WAT_TZ).strftime("%Y-%m-%d %H:%M WAT")
    device_label = summarize_user_agent(user_agent)
    ip_label = (client_ip or "unknown").strip()[:64]
    policy_summary = (
        f"{session_info.lock_policy_minutes}m Turnstile check / {session_info.ttl_policy_hours}h non-sliding cap"
    )

    if session_info.auth_event == "sign_up":
        subject = "Welcome to RemediateHQ (PayBridge NG) — Enroll Your Passkey"
        body = (
            f"Hello {session_info.user.full_name},\n\n"
            f"Your RemediateHQ workspace account for PayBridge NG has been provisioned.\n"
            f"- Auth Method: {session_info.auth_provider}\n"
            f"- Time: {wat_stamp}\n"
            f"- Device: {device_label} ({ip_label})\n"
            f"- Session Policy: {policy_summary}\n\n"
            "Next step: Enroll a FIDO2/WebAuthn passkey in /settings to bind your trusted device "
            "for instant passwordless sign-in."
        )
        audit_action = "AUTH_SIGN_UP_EMAIL_DISPATCHED"
    elif recovery_mode:
        subject = "RemediateHQ Security Alert — Restricted Passkey Recovery Sign-In (2h Cap)"
        body = (
            f"Hello {session_info.user.full_name},\n\n"
            f"SECURITY ALERT: Your passkey-protected account ({session_info.user.email}, role: {session_info.user.role}) "
            f"signed in via Email OTP recovery.\n"
            f"- Time: {wat_stamp}\n"
            f"- Device: {device_label} ({ip_label})\n"
            f"- Session Policy: RESTRICTED_RECOVERY (2h strict cap, step-up verification required)\n\n"
            "This session is under active compromise monitoring and requires a single-use recovery code "
            "(or independent Super-Admin break-glass approval) before portal access is granted. "
            "Any role-tampering attempt will immediately lock the account. "
            "If this wasn't you, contact a Super-Admin to revoke the session immediately."
        )
        audit_action = "OTP_DEVICE_RECOVERY_LOGIN"
    else:
        subject = f"RemediateHQ Sign-In Alert ({session_info.auth_provider})"
        body = (
            f"Hello {session_info.user.full_name},\n\n"
            f"A new RemediateHQ sign-in was verified on your account.\n"
            f"- Auth Method: {session_info.auth_provider}\n"
            f"- Time: {wat_stamp}\n"
            f"- Device: {device_label} ({ip_label})\n"
            f"- Session Policy: {policy_summary}\n\n"
            "If this wasn't you, revoke the session immediately from /settings."
        )
        audit_action = "AUTH_SIGN_IN_EMAIL_DISPATCHED"

    status_result: Literal["sent", "queued_sandbox", "failed"] = "queued_sandbox"
    recipients = [session_info.user.email]
    if recovery_mode:
        for directory_user in list_directory_users():
            if directory_user.role == "SUPER_ADMIN" and directory_user.email not in recipients:
                recipients.append(directory_user.email)
    try:
        delivered = await send_transactional_email(
            recipients,
            subject,
            body,
            settings=settings,
        )
        status_result = "sent" if delivered else "queued_sandbox"
    except Exception as exc:  # pragma: no cover - never block login on external email error
        logger.warning("Auth notification email dispatch failed safely: %s", exc)
        status_result = "failed"

    db = _open_db_session(settings)
    try:
        _record_audit_log(
            db=db,
            actor_id=session_info.user.id,
            actor_role=session_info.user.role,
            action=audit_action,
            target_type="user_session",
            target_id=str(session_info.session_id)[:40],
            summary=f"{session_info.auth_event} email {status_result} for {mask_email(session_info.user.email)} ({device_label}).",
        )
    finally:
        if db is not None:
            db.close()

    return status_result


async def dispatch_passkey_security_email(
    caller: SessionInfoResponse,
    *,
    event: Literal["enrolled", "revoked"],
    device_name: str,
    client_ip: str | None = None,
    user_agent: str | None = None,
) -> Literal["sent", "queued_sandbox", "failed"]:
    """Send a security email alert whenever a passkey is enrolled or revoked."""
    settings = get_settings()
    wat_stamp = datetime.now(timezone.utc).astimezone(WAT_TZ).strftime("%Y-%m-%d %H:%M WAT")
    client_label = summarize_user_agent(user_agent)
    ip_label = (client_ip or "unknown").strip()[:64]

    if event == "enrolled":
        subject = f"RemediateHQ Security Alert — New Passkey Enrolled ({device_name})"
        body = (
            f"Hello {caller.user.full_name},\n\n"
            f"A new FIDO2/WebAuthn passkey was bound to your RemediateHQ account.\n"
            f"- Passkey Label: {device_name}\n"
            f"- Time: {wat_stamp}\n"
            f"- Client: {client_label} ({ip_label})\n\n"
            "If you did not authorize this device, sign in with Email OTP and revoke the passkey immediately in /settings."
        )
    else:
        subject = f"RemediateHQ Security Alert — Passkey Revoked ({device_name})"
        body = (
            f"Hello {caller.user.full_name},\n\n"
            f"A FIDO2/WebAuthn passkey was removed from your RemediateHQ account.\n"
            f"- Passkey Label: {device_name}\n"
            f"- Time: {wat_stamp}\n"
            f"- Client: {client_label} ({ip_label})\n\n"
            "You can register a replacement device passkey anytime in /settings."
        )

    try:
        delivered = await send_transactional_email(
            [caller.user.email],
            subject,
            body,
            settings=settings,
        )
        return "sent" if delivered else "queued_sandbox"
    except Exception as exc:  # pragma: no cover
        logger.warning("Passkey security email dispatch failed safely: %s", exc)
        return "failed"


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
    *,
    is_restricted_recovery: bool = False,
) -> datetime:
    """Return the strict non-sliding expiry for a session under the user's CURRENT role.

    A session's stored `expires_at` is stamped at sign-in. If the user's role later
    becomes privileged (ADMIN / SUPER_ADMIN) without the session being revoked, the
    stored 24h expiry would let that session outlive the 12h strict policy and the
    UI would show e.g. "23h left" beside a "12h policy" badge. Restricted passkey
    recovery sessions are strictly clamped to 2 hours max.
    """
    if created_at.tzinfo is None:
        created_at = created_at.replace(tzinfo=timezone.utc)
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    ttl_hours = (
        RESTRICTED_RECOVERY_TTL_HOURS
        if is_restricted_recovery
        else (
            settings.ADMIN_SESSION_TTL_HOURS
            if role in PRIVILEGED_ROLES
            else settings.USER_SESSION_TTL_HOURS
        )
    )
    return min(expires_at, created_at + timedelta(hours=ttl_hours))


def validate_session_token(
    raw_token: str | None,
    *,
    allow_locked: bool = False,
    allow_unverified_recovery: bool = False,
) -> SessionInfoResponse:
    """Validate an active non-sliding session without extending `expires_at`.

    Raises 401 when missing/revoked/expired and 423 when compromise-locked, when
    restricted recovery step-up is pending, or when the Turnstile lock window elapsed.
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

            if getattr(user, "compromise_locked", False):
                raise HTTPException(
                    status_code=status.HTTP_423_LOCKED,
                    detail=(
                        "Account locked under automatic compromise protection. "
                        "An independent Super-Admin must review and unlock this account."
                    ),
                    headers={"X-RHQ-Session-State": "compromise_locked"},
                )

            is_restricted = bool(getattr(sess, "is_restricted_recovery", False))
            step_up_ok = bool(getattr(sess, "recovery_step_up_verified", True))
            failed_attempts = int(getattr(sess, "recovery_failed_attempts", 0) or 0)

            expires_at = _effective_session_expiry(
                sess.created_at,
                sess.expires_at,
                user.role,
                settings,
                is_restricted_recovery=is_restricted,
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

            if is_restricted and not step_up_ok and not allow_unverified_recovery:
                raise HTTPException(
                    status_code=status.HTTP_423_LOCKED,
                    detail=(
                        "Secondary recovery verification required: enter a single-use recovery code "
                        "or independent Super-Admin break-glass voucher."
                    ),
                    headers={"X-RHQ-Session-State": "recovery_step_up_required"},
                )

            ttl_policy_hours = (
                RESTRICTED_RECOVERY_TTL_HOURS
                if is_restricted
                else (
                    settings.ADMIN_SESSION_TTL_HOURS
                    if user.role in PRIVILEGED_ROLES
                    else settings.USER_SESSION_TTL_HOURS
                )
            )
            remaining_seconds = max(0, int((expires_at - now).total_seconds()))
            info = SessionInfoResponse(
                session_id=sess.id,
                user=_db_user_to_read(user),
                auth_provider=sess.auth_provider,  # type: ignore[arg-type]
                created_at=sess.created_at,
                expires_at=expires_at,
                ttl_policy_hours=ttl_policy_hours,
                remaining_seconds=remaining_seconds,
                is_non_sliding=True,
                is_otp_recovery=is_restricted,
                is_restricted_recovery=is_restricted,
                recovery_step_up_verified=step_up_ok,
                requires_recovery_step_up=is_restricted and not step_up_ok,
                recovery_failed_attempts=failed_attempts,
                recovery_max_attempts=RECOVERY_MAX_FAILED_ATTEMPTS,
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
        if mem_user.compromise_locked:
            raise HTTPException(
                status_code=status.HTTP_423_LOCKED,
                detail=(
                    "Account locked under automatic compromise protection. "
                    "An independent Super-Admin must review and unlock this account."
                ),
                headers={"X-RHQ-Session-State": "compromise_locked"},
            )
        is_restricted = mem_sess.is_restricted_recovery
        step_up_ok = mem_sess.recovery_step_up_verified
        effective_expires_at = _effective_session_expiry(
            mem_sess.created_at,
            mem_sess.expires_at,
            mem_user.role,
            settings,
            is_restricted_recovery=is_restricted,
        )
        if now >= effective_expires_at:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Session Expired (non-sliding TTL reached). Please sign in again.",
            )
        if is_restricted and not step_up_ok and not allow_unverified_recovery:
            raise HTTPException(
                status_code=status.HTTP_423_LOCKED,
                detail=(
                    "Secondary recovery verification required: enter a single-use recovery code "
                    "or independent Super-Admin break-glass voucher."
                ),
                headers={"X-RHQ-Session-State": "recovery_step_up_required"},
            )

        ttl_policy_hours = (
            RESTRICTED_RECOVERY_TTL_HOURS
            if is_restricted
            else (
                settings.ADMIN_SESSION_TTL_HOURS
                if mem_user.role in PRIVILEGED_ROLES
                else settings.USER_SESSION_TTL_HOURS
            )
        )
        remaining_seconds = max(0, int((effective_expires_at - now).total_seconds()))
        mem_info = SessionInfoResponse(
            session_id=mem_sess.id,
            user=_mem_user_to_read(mem_user),
            auth_provider=mem_sess.auth_provider,  # type: ignore[arg-type]
            created_at=mem_sess.created_at,
            expires_at=effective_expires_at,
            ttl_policy_hours=ttl_policy_hours,
            remaining_seconds=remaining_seconds,
            is_non_sliding=True,
            is_otp_recovery=is_restricted,
            is_restricted_recovery=is_restricted,
            recovery_step_up_verified=step_up_ok,
            requires_recovery_step_up=is_restricted and not step_up_ok,
            recovery_failed_attempts=mem_sess.recovery_failed_attempts,
            recovery_max_attempts=RECOVERY_MAX_FAILED_ATTEMPTS,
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
            sess_row = db.execute(
                select(UserSession).where(
                    UserSession.token_hash == token_hash,
                    UserSession.revoked_at.is_(None),
                )
            ).scalar_one_or_none()
            if sess_row is not None:
                credit_end = min(now, _ensure_utc(active_session.expires_at))
                delta = _credit_admin_work_delta(
                    sess_row.last_seen_at or sess_row.created_at,
                    credit_end,
                    active_session.user.role,
                )
                sess_row.worked_seconds = int(sess_row.worked_seconds or 0) + delta
                sess_row.last_seen_at = now
                sess_row.revoked_at = now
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
            credit_end = min(now, _ensure_utc(active_session.expires_at))
            delta = _credit_admin_work_delta(
                mem_sess.last_seen_at or mem_sess.created_at,
                credit_end,
                active_session.user.role,
            )
            mem_sess.worked_seconds += delta
            mem_sess.last_seen_at = now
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
                is_restricted = bool(getattr(sess, "is_restricted_recovery", False))
                step_up_ok = bool(getattr(sess, "recovery_step_up_verified", True))
                effective_exp = _effective_session_expiry(
                    sess.created_at,
                    sess.expires_at,
                    user.role,
                    settings,
                    is_restricted_recovery=is_restricted,
                )
                ttl_hours = (
                    RESTRICTED_RECOVERY_TTL_HOURS
                    if is_restricted
                    else (
                        settings.ADMIN_SESSION_TTL_HOURS
                        if user.role in PRIVILEGED_ROLES
                        else settings.USER_SESSION_TTL_HOURS
                    )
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
                        is_restricted_recovery=is_restricted,
                        recovery_step_up_verified=step_up_ok,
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
            is_restricted = sess.is_restricted_recovery
            step_up_ok = sess.recovery_step_up_verified
            effective_exp = _effective_session_expiry(
                sess.created_at,
                sess.expires_at,
                user.role,
                settings,
                is_restricted_recovery=is_restricted,
            )
            ttl_hours = (
                RESTRICTED_RECOVERY_TTL_HOURS
                if is_restricted
                else (
                    settings.ADMIN_SESSION_TTL_HOURS
                    if user.role in PRIVILEGED_ROLES
                    else settings.USER_SESSION_TTL_HOURS
                )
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
                    is_restricted_recovery=is_restricted,
                    recovery_step_up_verified=step_up_ok,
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
                    eff_exp = _effective_session_expiry(
                        sess.created_at, sess.expires_at, user.role, settings
                    )
                    credit_end = min(now, eff_exp)
                    delta = _credit_admin_work_delta(
                        sess.last_seen_at or sess.created_at, credit_end, user.role
                    )
                    sess.worked_seconds = int(sess.worked_seconds or 0) + delta
                    sess.last_seen_at = now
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
                user = _memory_store.users_by_id.get(sess.user_id)
                if user is None:
                    break
                if sess.revoked_at is None:
                    eff_exp = _effective_session_expiry(
                        sess.created_at, sess.expires_at, user.role, settings
                    )
                    credit_end = min(now, eff_exp)
                    delta = _credit_admin_work_delta(
                        sess.last_seen_at or sess.created_at, credit_end, user.role
                    )
                    sess.worked_seconds += delta
                    sess.last_seen_at = now
                    sess.revoked_at = now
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
    """Return non-secret Turnstile, Passkey/WebAuthn, OTP, and session retention posture."""
    settings = get_settings()
    if _has_real_turnstile_secret(settings):
        turnstile_mode: Literal["live_cloudflare", "dev_sandbox", "disabled_missing_key"] = "live_cloudflare"
    elif _is_dev_environment(settings):
        turnstile_mode = "dev_sandbox"
    else:
        turnstile_mode = "disabled_missing_key"

    try:
        rp_id = resolve_webauthn_rp_id(settings)
        passkey_enabled = True
    except HTTPException:
        rp_id = "unconfigured"
        passkey_enabled = False
    active_count = sum(1 for s in list_all_sessions() if not s.is_revoked)
    secure_flag = "Secure; " if not _is_dev_environment(settings) else ""
    return GovernanceStatusResponse(
        turnstile_mode=turnstile_mode,
        email_otp_ttl_minutes=settings.OTP_TTL_MINUTES,
        email_otp_rate_limit=f"{OTP_RATE_LIMIT_MAX_REQUESTS} requests / 15m per IP & email",
        email_otp_lockout_attempts=OTP_MAX_FAILED_ATTEMPTS,
        passkey_webauthn_enabled=passkey_enabled,
        webauthn_rp_id=rp_id,
        standard_user_session_ttl_hours=settings.USER_SESSION_TTL_HOURS,
        admin_session_ttl_hours=settings.ADMIN_SESSION_TTL_HOURS,
        standard_user_session_lock_minutes=settings.USER_SESSION_LOCK_MINUTES,
        admin_session_lock_minutes=settings.ADMIN_SESSION_LOCK_MINUTES,
        cookie_flags=f"HttpOnly; {secure_flag}SameSite=Lax (Non-Sliding)",
        active_sessions_count=active_count,
    )


def _session_record_fields(sess: Any) -> dict[str, Any]:
    """Normalize DB UserSession ORM row or _MemorySession dataclass into one dict."""
    return {
        "id": sess.id,
        "user_id": sess.user_id,
        "auth_provider": sess.auth_provider,
        "created_at": _ensure_utc(sess.created_at),
        "expires_at": _ensure_utc(sess.expires_at),
        "revoked_at": _ensure_utc(sess.revoked_at) if sess.revoked_at else None,
        "verified_at": _ensure_utc(sess.verified_at) if sess.verified_at else None,
        "last_seen_at": _ensure_utc(sess.last_seen_at) if sess.last_seen_at else None,
        "current_route": getattr(sess, "current_route", None),
        "current_activity": getattr(sess, "current_activity", None),
        "worked_seconds": int(getattr(sess, "worked_seconds", 0) or 0),
        "client_ip": getattr(sess, "client_ip", None),
        "user_agent": getattr(sess, "user_agent", None),
    }


def _build_user_session_summary(
    rec: dict[str, Any],
    *,
    role: str,
    settings: Settings,
    now: datetime,
    current_session_id: UUID,
) -> UserSessionSummaryRead:
    effective_exp = _effective_session_expiry(rec["created_at"], rec["expires_at"], role, settings)
    ttl_hours = (
        settings.ADMIN_SESSION_TTL_HOURS
        if role in PRIVILEGED_ROLES
        else settings.USER_SESSION_TTL_HOURS
    )
    is_inactive = rec["revoked_at"] is not None or now >= effective_exp
    rem = 0 if is_inactive else max(0, int((effective_exp - now).total_seconds()))
    lock_at = compute_session_lock_at(role, rec["verified_at"] or rec["created_at"], effective_exp)
    lock_rem = 0 if is_inactive else max(0, int((lock_at - now).total_seconds()))
    is_locked = (not is_inactive) and (now >= lock_at)

    return UserSessionSummaryRead(
        session_id=rec["id"],
        auth_provider=rec["auth_provider"],
        created_at=rec["created_at"],
        expires_at=effective_exp,
        last_seen_at=rec["last_seen_at"],
        current_route=rec["current_route"],
        current_activity=rec["current_activity"],
        client_ip=rec["client_ip"],
        user_agent=rec["user_agent"],
        device_summary=summarize_user_agent(rec["user_agent"]),
        ttl_policy_hours=ttl_hours,
        remaining_seconds=rem,
        lock_policy_minutes=session_lock_minutes(role),
        lock_remaining_seconds=lock_rem,
        is_locked=is_locked,
        is_revoked=is_inactive,
        revoked_at=rec["revoked_at"],
        is_current=rec["id"] == current_session_id,
    )


def _fetch_user_session_records(
    user_id: UUID,
    settings: Settings,
) -> list[dict[str, Any]]:
    db = _open_db_session(settings)
    if db is not None:
        try:
            rows = db.execute(
                select(UserSession)
                .where(UserSession.user_id == user_id)
                .order_by(UserSession.created_at.desc())
            ).scalars().all()
            return [_session_record_fields(r) for r in rows]
        except SQLAlchemyError:
            pass
        finally:
            db.close()

    with _memory_store.lock:
        rows = [
            _session_record_fields(s)
            for s in _memory_store.sessions_by_hash.values()
            if s.user_id == user_id
        ]
    rows.sort(key=lambda item: item["created_at"], reverse=True)
    return rows


def update_account_settings(
    user_id: UUID,
    payload: AccountSettingsUpdatePayload,
) -> tuple[AuthenticatedUserRead, list[str]]:
    """Allow an authenticated user to update their own display name & preferences (never role)."""
    settings = get_settings()
    changes: list[str] = []

    def _apply_to_obj(obj: Any, *, record_changes: bool = True) -> None:
        nonlocal changes
        if payload.full_name is not None and payload.full_name != obj.full_name:
            old_name = obj.full_name
            obj.full_name = payload.full_name
            if record_changes:
                changes.append(f"name '{old_name}' -> '{payload.full_name}'")
        if payload.sound_enabled is not None and payload.sound_enabled != obj.sound_enabled:
            obj.sound_enabled = payload.sound_enabled
            if record_changes:
                changes.append(f"sound_enabled={payload.sound_enabled}")
        if payload.email_login_alerts is not None and payload.email_login_alerts != obj.email_login_alerts:
            obj.email_login_alerts = payload.email_login_alerts
            if record_changes:
                changes.append(f"email_login_alerts={payload.email_login_alerts}")
        if payload.email_task_alerts is not None and payload.email_task_alerts != obj.email_task_alerts:
            obj.email_task_alerts = payload.email_task_alerts
            if record_changes:
                changes.append(f"email_task_alerts={payload.email_task_alerts}")
        if (
            payload.admin_presence_banners is not None
            and payload.admin_presence_banners != obj.admin_presence_banners
        ):
            obj.admin_presence_banners = payload.admin_presence_banners
            if record_changes:
                changes.append(f"admin_presence_banners={payload.admin_presence_banners}")

    updated_user: AuthenticatedUserRead | None = None
    db = _open_db_session(settings)
    if db is not None:
        try:
            user = db.execute(select(User).where(User.id == user_id)).scalar_one_or_none()
            if user is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")
            _apply_to_obj(user, record_changes=True)
            db.commit()
            db.refresh(user)
            updated_user = _db_user_to_read(user)
            if changes:
                _record_audit_log(
                    db=db,
                    actor_id=user.id,
                    actor_role=user.role,
                    action="ACCOUNT_SETTINGS_UPDATED",
                    target_type="user",
                    target_id=str(user.id)[:40],
                    summary=f"Updated own account settings ({', '.join(changes)}).",
                )
        except SQLAlchemyError as exc:
            db.rollback()
            if not _is_dev_environment(settings):
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Failed to save account settings.",
                ) from exc
        finally:
            db.close()

    with _memory_store.lock:
        mem_user = _memory_store.users_by_id.get(user_id)
        if mem_user is not None:
            _apply_to_obj(mem_user, record_changes=(updated_user is None))
            if updated_user is None:
                updated_user = _mem_user_to_read(mem_user)
        elif updated_user is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")

    if db is None and changes and updated_user is not None:
        _record_audit_log(
            db=None,
            actor_id=updated_user.id,
            actor_role=updated_user.role,
            action="ACCOUNT_SETTINGS_UPDATED",
            target_type="user",
            target_id=str(updated_user.id)[:40],
            summary=f"Updated own account settings ({', '.join(changes)}).",
        )

    assert updated_user is not None
    return updated_user, changes


def list_user_sessions(
    user_id: UUID,
    current_session_id: UUID,
    role: str,
) -> list[UserSessionSummaryRead]:
    """List login sessions scoped strictly to the authenticated user."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    records = _fetch_user_session_records(user_id, settings)
    return [
        _build_user_session_summary(
            rec,
            role=role,
            settings=settings,
            now=now,
            current_session_id=current_session_id,
        )
        for rec in records
    ]


def revoke_own_session(
    caller: SessionInfoResponse,
    target_session_id: UUID,
) -> tuple[UserSessionSummaryRead, bool]:
    """Revoke one of the caller's own sessions; reject cross-user attempts with 403."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    is_current = target_session_id == caller.session_id

    db = _open_db_session(settings)
    if db is not None:
        try:
            sess = db.execute(
                select(UserSession).where(UserSession.id == target_session_id)
            ).scalar_one_or_none()
            if sess is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Target session not found.",
                )
            if sess.user_id != caller.user.id:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Cannot revoke another user's session.",
                )
            if sess.revoked_at is None:
                eff_exp = _effective_session_expiry(
                    sess.created_at, sess.expires_at, caller.user.role, settings
                )
                credit_end = min(now, eff_exp)
                delta = _credit_admin_work_delta(
                    sess.last_seen_at or sess.created_at, credit_end, caller.user.role
                )
                sess.worked_seconds = int(sess.worked_seconds or 0) + delta
                sess.last_seen_at = now
                sess.revoked_at = now
                db.commit()
                db.refresh(sess)
            summary = _build_user_session_summary(
                _session_record_fields(sess),
                role=caller.user.role,
                settings=settings,
                now=now,
                current_session_id=caller.session_id,
            )
            _record_audit_log(
                db=db,
                actor_id=caller.user.id,
                actor_role=caller.user.role,
                action="AUTH_SESSION_SELF_REVOKED",
                target_type="user_session",
                target_id=str(target_session_id)[:40],
                summary="User revoked own session from Account & Session Tracker.",
            )
            return summary, is_current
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
        target_mem = next(
            (s for s in _memory_store.sessions_by_hash.values() if s.id == target_session_id),
            None,
        )
        if target_mem is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Target session not found.",
            )
        if target_mem.user_id != caller.user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Cannot revoke another user's session.",
            )
        if target_mem.revoked_at is None:
            eff_exp = _effective_session_expiry(
                target_mem.created_at, target_mem.expires_at, caller.user.role, settings
            )
            credit_end = min(now, eff_exp)
            delta = _credit_admin_work_delta(
                target_mem.last_seen_at or target_mem.created_at, credit_end, caller.user.role
            )
            target_mem.worked_seconds += delta
            target_mem.last_seen_at = now
            target_mem.revoked_at = now
        summary = _build_user_session_summary(
            _session_record_fields(target_mem),
            role=caller.user.role,
            settings=settings,
            now=now,
            current_session_id=caller.session_id,
        )
    _record_audit_log(
        db=None,
        actor_id=caller.user.id,
        actor_role=caller.user.role,
        action="AUTH_SESSION_SELF_REVOKED",
        target_type="user_session",
        target_id=str(target_session_id)[:40],
        summary="User revoked own session from Account & Session Tracker.",
    )
    return summary, is_current


def record_presence_heartbeat(
    caller: SessionInfoResponse,
    current_route: str,
    current_activity: str | None = None,
    *,
    event_type: PresenceEventType = "heartbeat",
    client_elapsed_seconds: int | None = None,
) -> PresenceHeartbeatResponse:
    """Update live route/activity and accumulate bounded admin work-time seconds."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    credit_end = min(now, _ensure_utc(caller.expires_at))
    clean_route, clean_activity = sanitize_route_and_activity(current_route, current_activity)
    total_worked = 0
    credited = 0

    db = _open_db_session(settings)
    if db is not None:
        try:
            sess = db.execute(
                select(UserSession).where(UserSession.id == caller.session_id)
            ).scalar_one_or_none()
            if sess is not None and sess.revoked_at is None:
                credited = _credit_admin_work_delta(
                    sess.last_seen_at or sess.created_at,
                    credit_end,
                    caller.user.role,
                    event_type=event_type,
                    client_elapsed_seconds=client_elapsed_seconds,
                )
                sess.worked_seconds = int(sess.worked_seconds or 0) + credited
                sess.last_seen_at = now
                sess.current_route = clean_route
                sess.current_activity = clean_activity
                db.commit()
                total_worked = int(sess.worked_seconds or 0)
                return PresenceHeartbeatResponse(
                    ok=True,
                    last_seen_at=now,
                    current_route=clean_route,
                    current_activity=clean_activity,
                    worked_seconds=total_worked,
                    credited_seconds=credited,
                    event_type=event_type,
                )
        except SQLAlchemyError as exc:
            db.rollback()
            if not _is_dev_environment(settings):
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Failed to record presence heartbeat.",
                ) from exc
        finally:
            db.close()

    with _memory_store.lock:
        mem_sess = next(
            (s for s in _memory_store.sessions_by_hash.values() if s.id == caller.session_id),
            None,
        )
        if mem_sess is not None and mem_sess.revoked_at is None:
            credited = _credit_admin_work_delta(
                mem_sess.last_seen_at or mem_sess.created_at,
                credit_end,
                caller.user.role,
                event_type=event_type,
                client_elapsed_seconds=client_elapsed_seconds,
            )
            mem_sess.worked_seconds += credited
            mem_sess.last_seen_at = now
            mem_sess.current_route = clean_route
            mem_sess.current_activity = clean_activity
            total_worked = mem_sess.worked_seconds

    return PresenceHeartbeatResponse(
        ok=True,
        last_seen_at=now,
        current_route=clean_route,
        current_activity=clean_activity,
        worked_seconds=total_worked,
        credited_seconds=credited,
        event_type=event_type,
    )


def _effective_worked_seconds(rec: dict[str, Any], role: str, now: datetime) -> int:
    if role not in PRIVILEGED_ROLES:
        return 0
    return int(rec.get("worked_seconds", 0) or 0)


def get_admin_work_time(caller: SessionInfoResponse) -> AdminWorkTimeResponse:
    """Compute cumulative & per-day active work hours strictly for caller's own admin profile."""
    if caller.user.role not in PRIVILEGED_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Work-time tracker is restricted to ADMIN and SUPER_ADMIN accounts.",
        )

    settings = get_settings()
    now = datetime.now(timezone.utc)
    today_wat = now.astimezone(WAT_TZ).date()
    seven_days_ago = today_wat - timedelta(days=6)
    records = _fetch_user_session_records(caller.user.id, settings)

    current_sec = 0
    today_sec = 0
    week_sec = 0
    total_sec = 0
    active_count = 0
    latest_route: str | None = None
    latest_seen: datetime | None = None
    daily_buckets: dict[str, dict[str, int]] = defaultdict(lambda: {"seconds": 0, "count": 0})

    for rec in records:
        sec = _effective_worked_seconds(rec, caller.user.role, now)
        total_sec += sec
        effective_exp = _effective_session_expiry(
            rec["created_at"], rec["expires_at"], caller.user.role, settings
        )
        if rec["revoked_at"] is None and now < effective_exp:
            active_count += 1
        if rec["id"] == caller.session_id:
            current_sec = sec
            latest_route = rec["current_route"] or latest_route
            latest_seen = rec["last_seen_at"] or latest_seen

        if latest_seen is None and rec["last_seen_at"] is not None:
            latest_seen = rec["last_seen_at"]
            latest_route = rec["current_route"]

        session_day = (rec["last_seen_at"] or rec["created_at"]).astimezone(WAT_TZ).date()
        day_iso = session_day.isoformat()
        daily_buckets[day_iso]["seconds"] += sec
        daily_buckets[day_iso]["count"] += 1
        if session_day == today_wat:
            today_sec += sec
        if session_day >= seven_days_ago:
            week_sec += sec

    daily_hours = [
        DailyWorkHoursRead(
            date=day_str,
            worked_seconds=vals["seconds"],
            worked_hours=round(vals["seconds"] / 3600.0, 2),
            session_count=vals["count"],
        )
        for day_str, vals in sorted(daily_buckets.items(), reverse=True)
    ]

    return AdminWorkTimeResponse(
        user_id=caller.user.id,
        current_session_seconds=current_sec,
        today_seconds=today_sec,
        last_7_days_seconds=week_sec,
        total_seconds=total_sec,
        today_hours=round(today_sec / 3600.0, 2),
        last_7_days_hours=round(week_sec / 3600.0, 2),
        total_hours=round(total_sec / 3600.0, 2),
        active_sessions_count=active_count,
        tracked_sessions_count=len(records),
        current_route=latest_route,
        last_seen_at=latest_seen,
        daily_hours=daily_hours,
    )


def list_admin_presence_records(
    caller: SessionInfoResponse,
    recent_audit_logs: list[AuditLogRead],
) -> AdminPresenceOverviewResponse:
    """Return online badges, active module movement & flow for all Admins/Super-Admins.

    Strictly omits private worked_seconds / hours for other accounts.
    """
    if caller.user.role not in PRIVILEGED_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin presence board is restricted to ADMIN and SUPER_ADMIN.",
        )

    settings = get_settings()
    now = datetime.now(timezone.utc)
    directory_admins = [u for u in list_directory_users() if u.role in PRIVILEGED_ROLES]
    admin_ids = {u.id for u in directory_admins}

    # Fetch sessions across privileged users
    sessions_by_user: dict[UUID, list[dict[str, Any]]] = defaultdict(list)
    db = _open_db_session(settings)
    used_db = False
    if db is not None:
        try:
            if admin_ids:
                rows = db.execute(
                    select(UserSession)
                    .where(UserSession.user_id.in_(admin_ids))
                    .order_by(UserSession.created_at.desc())
                ).scalars().all()
                for row in rows:
                    sessions_by_user[row.user_id].append(_session_record_fields(row))
            used_db = True
        except SQLAlchemyError:
            pass
        finally:
            db.close()

    if not used_db:
        with _memory_store.lock:
            for s in _memory_store.sessions_by_hash.values():
                if s.user_id in admin_ids:
                    sessions_by_user[s.user_id].append(_session_record_fields(s))

    # Map audit actions per admin
    movements_by_admin: dict[UUID, list[AdminMovementRead]] = defaultdict(list)
    recent_flow: list[AdminMovementRead] = []
    for entry in recent_audit_logs:
        item = AdminMovementRead(
            action=entry.action,
            target_type=entry.target_type,
            target_id=entry.target_id,
            summary=entry.summary,
            created_at=entry.created_at,
            actor_name=entry.actor_name,
            actor_role=entry.actor_role,
        )
        if entry.actor_id in admin_ids and len(movements_by_admin[entry.actor_id]) < 4:
            movements_by_admin[entry.actor_id].append(item)
        if len(recent_flow) < 12:
            recent_flow.append(item)

    members: list[AdminPresenceMemberRead] = []
    online_count = 0
    locked_count = 0

    for admin in directory_admins:
        recs = sorted(
            sessions_by_user.get(admin.id, []),
            key=lambda r: r["last_seen_at"] or r["created_at"],
            reverse=True,
        )
        active_recs = []
        unlocked_recent = None
        locked_active = None
        latest_seen = recs[0]["last_seen_at"] or recs[0]["created_at"] if recs else None
        latest_route = recs[0]["current_route"] if recs else None
        latest_activity = recs[0]["current_activity"] if recs else None

        for rec in recs:
            eff_exp = _effective_session_expiry(rec["created_at"], rec["expires_at"], admin.role, settings)
            if rec["revoked_at"] is not None or now >= eff_exp:
                continue
            active_recs.append(rec)
            lock_at = compute_session_lock_at(admin.role, rec["verified_at"] or rec["created_at"], eff_exp)
            seen_ts = rec["last_seen_at"] or rec["created_at"]
            if now >= lock_at:
                if locked_active is None:
                    locked_active = rec
            elif (now - seen_ts).total_seconds() <= ONLINE_PRESENCE_WINDOW_SECONDS:
                if unlocked_recent is None:
                    unlocked_recent = rec

        if unlocked_recent is not None:
            member_status: Literal["online", "locked", "offline"] = "online"
            latest_seen = unlocked_recent["last_seen_at"] or unlocked_recent["created_at"]
            latest_route = unlocked_recent["current_route"] or "/dashboard"
            latest_activity = unlocked_recent["current_activity"] or "Active in portal"
            online_count += 1
        elif locked_active is not None:
            member_status = "locked"
            latest_seen = locked_active["last_seen_at"] or locked_active["created_at"]
            latest_route = locked_active["current_route"]
            latest_activity = "Locked — awaiting Cloudflare Turnstile check"
            locked_count += 1
        else:
            member_status = "offline"

        members.append(
            AdminPresenceMemberRead(
                user_id=admin.id,
                full_name=admin.full_name,
                email=admin.email,
                role=admin.role,  # type: ignore[arg-type]
                domain_specialty=admin.domain_specialty,
                status=member_status,
                is_online=member_status == "online",
                is_self=admin.id == caller.user.id,
                current_route=latest_route,
                current_activity=latest_activity,
                last_seen_at=latest_seen,
                active_sessions=len(active_recs),
                recent_movements=movements_by_admin.get(admin.id, []),
            )
        )

    members.sort(
        key=lambda m: (
            0 if m.status == "online" else 1 if m.status == "locked" else 2,
            0 if m.is_self else 1,
            m.full_name,
        )
    )

    # Compute 10x7 activity heatmap (70 cells) from last 10 days x 7 blocks + active sessions
    heatmap = [0] * 70
    for rec_list in sessions_by_user.values():
        for rec in rec_list:
            seen_dt = rec["last_seen_at"] or rec["created_at"]
            days_ago = (now.astimezone(WAT_TZ).date() - seen_dt.astimezone(WAT_TZ).date()).days
            if 0 <= days_ago < 10:
                col = 9 - days_ago
                row = min(6, seen_dt.astimezone(WAT_TZ).hour // 4)
                idx = row * 10 + col
                heatmap[idx] = min(3, heatmap[idx] + 1)
    for movement in recent_flow:
        days_ago = (now.astimezone(WAT_TZ).date() - _ensure_utc(movement.created_at).astimezone(WAT_TZ).date()).days
        if 0 <= days_ago < 10:
            col = 9 - days_ago
            row = min(6, _ensure_utc(movement.created_at).astimezone(WAT_TZ).hour // 4)
            idx = row * 10 + col
            heatmap[idx] = min(3, max(1, heatmap[idx] + 1))

    # Recent admin login/logout corner banner events (last 15 minutes, newest first)
    banner_events: list[AdminPresenceBannerEventRead] = []
    admin_map = {a.id: a for a in directory_admins}
    all_user_sessions = [rec for recs in sessions_by_user.values() for rec in recs]
    all_user_sessions.sort(
        key=lambda r: r["revoked_at"] or r["created_at"],
        reverse=True,
    )
    cutoff = now - timedelta(minutes=15)
    for rec in all_user_sessions:
        admin = admin_map.get(rec["user_id"])
        if admin is None:
            continue
        if rec["revoked_at"] is not None and rec["revoked_at"] >= cutoff:
            banner_events.append(
                AdminPresenceBannerEventRead(
                    event_id=f"logout:{rec['id']}",
                    admin_id=admin.id,
                    admin_name=admin.full_name,
                    admin_role=admin.role,  # type: ignore[arg-type]
                    event_type="logout",
                    auth_provider=rec["auth_provider"],
                    occurred_at=rec["revoked_at"],
                )
            )
        if rec["created_at"] >= cutoff:
            banner_events.append(
                AdminPresenceBannerEventRead(
                    event_id=f"login:{rec['id']}",
                    admin_id=admin.id,
                    admin_name=admin.full_name,
                    admin_role=admin.role,  # type: ignore[arg-type]
                    event_type="login",
                    auth_provider=rec["auth_provider"],
                    occurred_at=rec["created_at"],
                )
            )
    banner_events.sort(key=lambda e: e.occurred_at, reverse=True)

    return AdminPresenceOverviewResponse(
        online_count=online_count,
        locked_count=locked_count,
        total_admins=len(members),
        admins=members,
        activity_heatmap=heatmap,
        recent_flow=recent_flow,
        recent_auth_events=banner_events[:10],
    )


def get_admin_attendance_log(
    caller: SessionInfoResponse,
    recent_audit_logs: list[AuditLogRead],
) -> AdminAttendanceResponse:
    """Return private attendance log (login/logout, duration, actions) for caller ONLY."""
    if caller.user.role not in PRIVILEGED_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin attendance ledger is restricted to ADMIN and SUPER_ADMIN.",
        )

    settings = get_settings()
    now = datetime.now(timezone.utc)
    records = _fetch_user_session_records(caller.user.id, settings)
    caller_logs = [log for log in recent_audit_logs if log.actor_id == caller.user.id]

    entries: list[AdminAttendanceEntryRead] = []
    total_worked = 0

    for rec in records:
        eff_exp = _effective_session_expiry(
            rec["created_at"], rec["expires_at"], caller.user.role, settings
        )
        lock_at = compute_session_lock_at(
            caller.user.role, rec["verified_at"] or rec["created_at"], eff_exp
        )
        if rec["revoked_at"] is not None:
            session_status: Literal["active", "locked", "logged_out", "expired"] = "logged_out"
            end_ts = rec["revoked_at"]
        elif now >= eff_exp:
            session_status = "expired"
            end_ts = eff_exp
        elif now >= lock_at:
            session_status = "locked"
            end_ts = now
        else:
            session_status = "active"
            end_ts = now

        worked_sec = _effective_worked_seconds(rec, caller.user.role, now)
        total_worked += worked_sec
        wall_sec = max(0, int((end_ts - rec["created_at"]).total_seconds()))

        window_end = end_ts + timedelta(seconds=5)
        matched_actions = [
            AdminMovementRead(
                action=log.action,
                target_type=log.target_type,
                target_id=log.target_id,
                summary=log.summary,
                created_at=log.created_at,
                actor_name=log.actor_name,
                actor_role=log.actor_role,
            )
            for log in caller_logs
            if rec["created_at"] - timedelta(seconds=2) <= _ensure_utc(log.created_at) <= window_end
        ][:6]

        entries.append(
            AdminAttendanceEntryRead(
                session_id=rec["id"],
                auth_provider=rec["auth_provider"],
                login_at=rec["created_at"],
                logout_at=rec["revoked_at"] or (eff_exp if session_status == "expired" else None),
                last_seen_at=rec["last_seen_at"],
                status=session_status,
                worked_seconds=worked_sec,
                worked_hours=round(worked_sec / 3600.0, 2),
                wall_duration_seconds=wall_sec,
                device_summary=summarize_user_agent(rec["user_agent"]),
                client_ip=rec["client_ip"],
                current_route=rec["current_route"],
                key_actions=matched_actions,
            )
        )

    return AdminAttendanceResponse(
        admin_id=caller.user.id,
        admin_name=caller.user.full_name,
        admin_role=caller.user.role,  # type: ignore[arg-type]
        total_sessions=len(entries),
        total_worked_seconds=total_worked,
        total_worked_hours=round(total_worked / 3600.0, 2),
        entries=entries,
    )
