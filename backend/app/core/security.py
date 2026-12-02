"""Security, Segregation of Duties (SoD), Session TTL, and Link Sanitization helpers."""

from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse
from uuid import UUID

from fastapi import HTTPException, status

from app.core.config import get_settings

STANDARD_ROLES = frozenset({"USER", "CONTROL_OWNER", "EVIDENCE_REVIEWER", "READ_ONLY_AUDITOR"})
PRIVILEGED_ROLES = frozenset({"ADMIN", "SUPER_ADMIN"})
ALL_ROLES = STANDARD_ROLES | PRIVILEGED_ROLES


def enforce_segregation_of_duties(
    actor_id: UUID,
    owner_id: UUID,
    action_name: str,
) -> None:
    """Block Control Owners from approving, testing, or closing their own records.

    Raises HTTP 403 Forbidden whenever `actor_id == owner_id`, regardless of
    whether the actor holds ADMIN or SUPER_ADMIN privileges.
    """
    if actor_id == owner_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                f"Segregation of Duties violation: owner cannot perform "
                f"'{action_name}' on their own assigned record."
            ),
        )


def compute_session_expiry(role: str, created_at: datetime | None = None) -> datetime:
    """Compute strict non-sliding session expiration timestamp.

    - ADMIN / SUPER_ADMIN: 12 hours strict
    - CONTROL_OWNER / EVIDENCE_REVIEWER / READ_ONLY_AUDITOR: 24 hours max
    """
    if role not in ALL_ROLES:
        raise ValueError(f"Unsupported role '{role}' for session policy calculation.")

    settings = get_settings()
    base_time = created_at or datetime.now(timezone.utc)
    if base_time.tzinfo is None:
        base_time = base_time.replace(tzinfo=timezone.utc)

    ttl_hours = (
        settings.ADMIN_SESSION_TTL_HOURS
        if role in PRIVILEGED_ROLES
        else settings.USER_SESSION_TTL_HOURS
    )
    return base_time + timedelta(hours=ttl_hours)


def session_lock_minutes(role: str) -> int:
    """Return the Cloudflare Turnstile step-up lock window for a role.

    - ADMIN / SUPER_ADMIN: 30 minutes (default)
    - Standard users: 20 minutes (default)
    """
    settings = get_settings()
    return (
        settings.ADMIN_SESSION_LOCK_MINUTES
        if role in PRIVILEGED_ROLES
        else settings.USER_SESSION_LOCK_MINUTES
    )


def compute_session_lock_at(
    role: str,
    verified_at: datetime,
    absolute_expires_at: datetime,
) -> datetime:
    """Compute when a session locks, never later than its absolute non-sliding expiry."""
    if verified_at.tzinfo is None:
        verified_at = verified_at.replace(tzinfo=timezone.utc)
    if absolute_expires_at.tzinfo is None:
        absolute_expires_at = absolute_expires_at.replace(tzinfo=timezone.utc)
    return min(absolute_expires_at, verified_at + timedelta(minutes=session_lock_minutes(role)))


def validate_https_evidence_url(raw_url: str) -> str:
    """Enforce strict `https://` protocol validation for external evidence links.

    Blocks `javascript:`, `data:`, `vbscript:`, `file:`, and insecure `http://` schemes.
    """
    cleaned = raw_url.strip()
    parsed = urlparse(cleaned)
    if parsed.scheme.lower() != "https" or not parsed.netloc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="External evidence links must use a valid https:// URL.",
        )
    return cleaned
