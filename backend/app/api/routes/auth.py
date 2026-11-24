"""Authentication & strict non-sliding session enforcement routes."""

from __future__ import annotations

from typing import Literal
from urllib.parse import urlparse
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from fastapi.responses import JSONResponse, RedirectResponse

from app.core.config import get_settings
from app.schemas.grc import (
    AccountSettingsUpdatePayload,
    AdminWorkTimeResponse,
    LogoutResponse,
    OAuthInitResponse,
    OtpRequestPayload,
    OtpRequestResponse,
    OtpVerifyPayload,
    PresenceHeartbeatPayload,
    PresenceHeartbeatResponse,
    ResumeSessionPayload,
    SessionInfoResponse,
    UserRole,
    UserSessionSummaryRead,
)
from app.services.session_service import (
    OAUTH_STATE_COOKIE_NAME,
    build_oauth_authorization_redirect,
    clear_session_cookie,
    create_otp_challenge,
    create_user_session,
    dispatch_auth_activity_email,
    exchange_oauth_callback,
    get_admin_work_time,
    list_user_sessions,
    record_presence_heartbeat,
    resume_locked_session,
    revoke_own_session,
    revoke_session_token,
    set_session_cookie,
    update_account_settings,
    validate_session_token,
    verify_otp_challenge,
    verify_turnstile_token,
)

router = APIRouter(tags=["Authentication & Sessions"])


def _extract_client_ip(request: Request) -> str:
    """Resolve client IP preferring Cloudflare/proxy header when present."""
    cf_ip = request.headers.get("cf-connecting-ip")
    if cf_ip and cf_ip.strip():
        return cf_ip.strip()
    forwarded_for = request.headers.get("x-forwarded-for")
    if forwarded_for and forwarded_for.strip():
        return forwarded_for.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def _validated_app_origin(app_url: str, environment: str) -> str:
    """Validate public frontend origin before post-OAuth redirect (prevents open redirects)."""
    cleaned = (app_url or "").strip().rstrip("/")
    parsed = urlparse(cleaned)
    is_https = parsed.scheme == "https" and bool(parsed.netloc)
    is_loopback_http = (
        parsed.scheme == "http" and parsed.hostname in ("localhost", "127.0.0.1")
    )
    if is_https or is_loopback_http:
        return cleaned
    if environment.strip().lower() == "development":
        return "http://localhost:3000"
    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="NEXT_PUBLIC_APP_URL must be a valid HTTPS or loopback origin.",
    )


def _extract_session_token(request: Request) -> str | None:
    """Read session token from HttpOnly cookie or Authorization Bearer header."""
    settings = get_settings()
    cookie_token = request.cookies.get(settings.SESSION_COOKIE_NAME)
    if cookie_token:
        return cookie_token
    auth_header = request.headers.get("authorization")
    if auth_header and auth_header.lower().startswith("bearer "):
        return auth_header[7:].strip()
    return None


def get_current_session(request: Request) -> SessionInfoResponse:
    """FastAPI dependency enforcing an active, unlocked, non-expired, non-revoked session.

    Returns 401 (sign in again) or 423 (Cloudflare Turnstile resume required).
    """
    raw_token = _extract_session_token(request)
    return validate_session_token(raw_token)


def require_roles(*allowed_roles: UserRole):
    """FastAPI dependency enforcing RBAC across protected endpoints."""

    def _guard(session: SessionInfoResponse = Depends(get_current_session)) -> SessionInfoResponse:
        if session.user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Insufficient role permissions for this resource.",
            )
        return session

    return _guard


@router.post("/otp/request", response_model=OtpRequestResponse)
async def request_otp(
    payload: OtpRequestPayload,
    request: Request,
) -> OtpRequestResponse:
    """Verify Cloudflare Turnstile, enforce rate limits, and issue 6-digit Email OTP."""
    client_ip = _extract_client_ip(request)
    await verify_turnstile_token(payload.turnstile_token, client_ip=client_ip)
    return await create_otp_challenge(
        email=payload.email,
        client_ip=client_ip,
        full_name=payload.full_name,
    )


def _extract_user_agent(request: Request) -> str | None:
    ua = request.headers.get("user-agent")
    return ua.strip()[:255] if ua and ua.strip() else None


@router.post("/otp/verify", response_model=SessionInfoResponse)
async def verify_otp(
    payload: OtpVerifyPayload,
    request: Request,
    response: Response,
) -> SessionInfoResponse:
    """Verify 6-digit OTP, issue strict session cookie, and trigger sign-in/up email."""
    verify_otp_challenge(email=payload.email, otp_code=payload.otp_code)
    client_ip = _extract_client_ip(request)
    user_agent = _extract_user_agent(request)
    raw_token, session_info = create_user_session(
        email=payload.email,
        auth_provider="EMAIL_OTP",
        client_ip=client_ip,
        user_agent=user_agent,
    )
    email_status = await dispatch_auth_activity_email(
        session_info,
        client_ip=client_ip,
        user_agent=user_agent,
    )
    session_info = session_info.model_copy(update={"auth_email_status": email_status})
    set_session_cookie(response, raw_token, session_info.remaining_seconds)
    return session_info


@router.get("/oauth/{provider}", response_model=OAuthInitResponse)
async def oauth_authorize(
    provider: str,
    request: Request,
    turnstile_token: str = Query(..., min_length=1),
    mode: Literal["redirect", "json"] = Query(default="redirect"),
) -> Response:
    """Verify Cloudflare Turnstile and initiate Google or Microsoft OAuth 2.0 PKCE flow."""
    normalized_provider = provider.strip().lower()
    if normalized_provider not in ("google", "microsoft"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported OAuth provider. Choose 'google' or 'microsoft'.",
        )

    client_ip = _extract_client_ip(request)
    await verify_turnstile_token(turnstile_token, client_ip=client_ip)

    oauth_init = build_oauth_authorization_redirect(normalized_provider)  # type: ignore[arg-type]
    settings = get_settings()
    is_secure = settings.ENVIRONMENT.strip().lower() != "development"

    if mode == "json":
        res: Response = JSONResponse(content=oauth_init.model_dump())
    else:
        res = RedirectResponse(url=oauth_init.authorization_url, status_code=status.HTTP_302_FOUND)

    res.set_cookie(
        key=OAUTH_STATE_COOKIE_NAME,
        value=oauth_init.state,
        max_age=600,
        httponly=True,
        secure=is_secure,
        samesite="lax",
        path="/",
    )
    return res


@router.get("/oauth/{provider}/callback")
async def oauth_callback(
    provider: str,
    request: Request,
    code: str = Query(..., min_length=1),
    state: str = Query(..., min_length=1),
) -> RedirectResponse:
    """Complete Google or Microsoft OAuth PKCE callback and set HttpOnly session cookie."""
    normalized_provider = provider.strip().lower()
    if normalized_provider not in ("google", "microsoft"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported OAuth provider.",
        )

    cookie_state = request.cookies.get(OAUTH_STATE_COOKIE_NAME)
    client_ip = _extract_client_ip(request)
    user_agent = _extract_user_agent(request)
    raw_token, session_info = await exchange_oauth_callback(
        provider=normalized_provider,  # type: ignore[arg-type]
        code=code,
        state=state,
        cookie_state=cookie_state,
        client_ip=client_ip,
        user_agent=user_agent,
    )
    await dispatch_auth_activity_email(
        session_info,
        client_ip=client_ip,
        user_agent=user_agent,
    )

    settings = get_settings()
    app_url = _validated_app_origin(settings.NEXT_PUBLIC_APP_URL, settings.ENVIRONMENT)
    redirect = RedirectResponse(
        url=f"{app_url}/dashboard?auth_event={session_info.auth_event}",
        status_code=status.HTTP_302_FOUND,
    )
    set_session_cookie(redirect, raw_token, session_info.remaining_seconds)
    redirect.delete_cookie(
        key=OAUTH_STATE_COOKIE_NAME,
        httponly=True,
        secure=settings.ENVIRONMENT.strip().lower() != "development",
        samesite="lax",
        path="/",
    )
    return redirect


@router.get("/session", response_model=SessionInfoResponse)
def read_current_session(request: Request) -> SessionInfoResponse:
    """Return non-sliding session state (incl. `is_locked`) or 401 Unauthorized.

    A locked session is still reported here (with `is_locked=true`) so the portal can
    show the Cloudflare Turnstile resume screen; every protected GRC API returns 423.
    """
    return validate_session_token(_extract_session_token(request), allow_locked=True)


@router.post("/session/resume", response_model=SessionInfoResponse)
async def resume_session(
    payload: ResumeSessionPayload,
    request: Request,
) -> SessionInfoResponse:
    """Re-verify Cloudflare Turnstile to unlock THIS session (absolute expiry unchanged)."""
    return await resume_locked_session(
        _extract_session_token(request),
        payload.turnstile_token,
        client_ip=_extract_client_ip(request),
    )


@router.post("/logout", response_model=LogoutResponse)
def logout(
    request: Request,
    response: Response,
) -> LogoutResponse:
    """Revoke active session token and expire the HttpOnly session cookie."""
    raw_token = _extract_session_token(request)
    revoked_id, revoked_at = revoke_session_token(raw_token)
    clear_session_cookie(response)
    return LogoutResponse(
        status="logged_out",
        revoked_session_id=revoked_id,
        revoked_at=revoked_at,
    )


@router.patch("/me", response_model=SessionInfoResponse)
def update_my_account_settings(
    payload: AccountSettingsUpdatePayload,
    request: Request,
    session: SessionInfoResponse = Depends(get_current_session),
) -> SessionInfoResponse:
    """Update authenticated user's own display name & preferences (role/email immutable)."""
    updated_user, changes = update_account_settings(session.user.id, payload)
    refreshed = validate_session_token(_extract_session_token(request))
    if changes:
        from app.services import grc_service

        grc_service.record_external_audit_event(
            session=refreshed.model_copy(update={"user": updated_user}),
            action="ACCOUNT_SETTINGS_UPDATED",
            target_type="user",
            target_id=str(updated_user.id)[:40],
            summary=f"Updated account settings ({', '.join(changes)}).",
        )
    return refreshed


@router.get("/sessions", response_model=list[UserSessionSummaryRead])
def read_my_login_sessions(
    session: SessionInfoResponse = Depends(get_current_session),
) -> list[UserSessionSummaryRead]:
    """List personal login sessions (active, locked, and revoked) for the caller."""
    return list_user_sessions(
        user_id=session.user.id,
        current_session_id=session.session_id,
        role=session.user.role,
    )


@router.delete("/sessions/{session_id}", response_model=UserSessionSummaryRead)
def revoke_my_login_session(
    session_id: UUID,
    response: Response,
    session: SessionInfoResponse = Depends(get_current_session),
) -> UserSessionSummaryRead:
    """Terminate one of the caller's own login sessions (403 on other users' sessions)."""
    revoked, is_current = revoke_own_session(session, session_id)
    if is_current:
        clear_session_cookie(response)
    return revoked


@router.post("/presence/heartbeat", response_model=PresenceHeartbeatResponse)
def push_presence_heartbeat(
    payload: PresenceHeartbeatPayload,
    session: SessionInfoResponse = Depends(get_current_session),
) -> PresenceHeartbeatResponse:
    """Record live portal route heartbeat and bound-accumulate active admin work seconds."""
    return record_presence_heartbeat(
        caller=session,
        current_route=payload.current_route,
        current_activity=payload.current_activity,
        event_type=payload.event_type,
        client_elapsed_seconds=payload.client_elapsed_seconds,
    )


@router.get("/account/work-time", response_model=AdminWorkTimeResponse)
def read_admin_own_work_time(
    session: SessionInfoResponse = Depends(require_roles("ADMIN", "SUPER_ADMIN")),
) -> AdminWorkTimeResponse:
    """Return private active work-time metrics visible only in the caller's profile."""
    return get_admin_work_time(session)
