"""Authentication & strict non-sliding session enforcement routes."""

from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status

from app.core.config import get_settings
from app.schemas.grc import (
    AccountSettingsUpdatePayload,
    AdminWorkTimeResponse,
    LogoutResponse,
    OtpRequestPayload,
    BreakglassRequestCreate,
    OtpRequestResponse,
    OtpVerifyPayload,
    PasskeyCredentialRead,
    PasskeyLoginOptionsRequest,
    PasskeyLoginOptionsResponse,
    PasskeyLoginVerifyPayload,
    PasskeyRegistrationOptionsRequest,
    PasskeyRegistrationOptionsResponse,
    PasskeyRegistrationVerifyPayload,
    PresenceHeartbeatPayload,
    PresenceHeartbeatResponse,
    RecoveryCodesGeneratedResponse,
    RecoveryCodeStatusResponse,
    RecoveryStepUpVerifyPayload,
    ResumeSessionPayload,
    SessionInfoResponse,
    UserRole,
    UserSessionSummaryRead,
)
from app.services.passkey_service import (
    count_user_passkeys,
    create_passkey_login_options,
    create_passkey_registration_options,
    delete_user_passkey,
    list_user_passkeys,
    verify_and_store_passkey_registration,
    verify_passkey_login,
)
from app.services.recovery_service import (
    generate_recovery_codes_for_user,
    get_recovery_code_status,
    has_any_recovery_codes,
    request_breakglass_recovery,
    verify_recovery_step_up,
)
from app.services.session_service import (
    clear_session_cookie,
    create_otp_challenge,
    create_user_session,
    dispatch_auth_activity_email,
    dispatch_passkey_security_email,
    get_admin_work_time,
    list_directory_users,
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
    """Verify 6-digit OTP, issue strict session cookie, and trigger sign-in/up or recovery alert."""
    verify_otp_challenge(email=payload.email, otp_code=payload.otp_code)
    client_ip = _extract_client_ip(request)
    user_agent = _extract_user_agent(request)
    existing_user = next(
        (u for u in list_directory_users() if u.email.lower() == payload.email.lower()),
        None,
    )
    is_otp_recovery = existing_user is not None and count_user_passkeys(existing_user.id) > 0
    raw_token, session_info = create_user_session(
        email=payload.email,
        auth_provider="EMAIL_OTP",
        client_ip=client_ip,
        user_agent=user_agent,
        is_restricted_recovery=is_otp_recovery,
    )
    email_status = await dispatch_auth_activity_email(
        session_info,
        client_ip=client_ip,
        user_agent=user_agent,
        recovery_mode=is_otp_recovery,
    )
    session_info = session_info.model_copy(
        update={
            "auth_email_status": email_status,
            "is_otp_recovery": is_otp_recovery,
        }
    )
    set_session_cookie(response, raw_token, session_info.remaining_seconds)
    return session_info


@router.get("/passkeys", response_model=list[PasskeyCredentialRead])
def read_my_passkeys(
    session: SessionInfoResponse = Depends(get_current_session),
) -> list[PasskeyCredentialRead]:
    """List FIDO2/WebAuthn passkeys registered exclusively to the caller."""
    return list_user_passkeys(session.user.id)


@router.post("/passkey/register/options", response_model=PasskeyRegistrationOptionsResponse)
def request_passkey_registration_options(
    payload: PasskeyRegistrationOptionsRequest | None = None,
    session: SessionInfoResponse = Depends(get_current_session),
) -> PasskeyRegistrationOptionsResponse:
    """Issue a single-use WebAuthn registration challenge for the authenticated user."""
    _ = payload
    return create_passkey_registration_options(session)


@router.post("/passkey/register/verify", response_model=PasskeyCredentialRead)
async def verify_passkey_registration(
    payload: PasskeyRegistrationVerifyPayload,
    request: Request,
    session: SessionInfoResponse = Depends(get_current_session),
) -> PasskeyCredentialRead:
    """Verify WebAuthn attestationObject, bind passkey, mint initial recovery codes, and email alert."""
    created = verify_and_store_passkey_registration(session, payload)
    if not has_any_recovery_codes(session.user.id):
        generated = generate_recovery_codes_for_user(
            session.user.id,
            session.user.role,
            reason="initial_passkey_enrollment",
        )
        created = created.model_copy(update={"recovery_codes": generated.recovery_codes})
    await dispatch_passkey_security_email(
        session,
        event="enrolled",
        device_name=created.device_name,
        client_ip=_extract_client_ip(request),
        user_agent=_extract_user_agent(request),
    )
    return created


@router.delete("/passkeys/{passkey_id}")
async def remove_my_passkey(
    passkey_id: UUID,
    request: Request,
    session: SessionInfoResponse = Depends(get_current_session),
) -> dict[str, object]:
    """Delete one of the caller's own passkeys (403 Forbidden on peer passkeys)."""
    result = delete_user_passkey(session, passkey_id)
    await dispatch_passkey_security_email(
        session,
        event="revoked",
        device_name=str(result.get("device_name") or "Security Passkey"),
        client_ip=_extract_client_ip(request),
        user_agent=_extract_user_agent(request),
    )
    return result


@router.post("/passkey/login/options", response_model=PasskeyLoginOptionsResponse)
async def request_passkey_login_options(
    payload: PasskeyLoginOptionsRequest,
    request: Request,
) -> PasskeyLoginOptionsResponse:
    """Verify Cloudflare Turnstile and issue a WebAuthn passwordless sign-in challenge."""
    client_ip = _extract_client_ip(request)
    await verify_turnstile_token(payload.turnstile_token, client_ip=client_ip)
    return create_passkey_login_options(email=payload.email)


@router.post("/passkey/login/verify", response_model=SessionInfoResponse)
async def complete_passkey_login(
    payload: PasskeyLoginVerifyPayload,
    request: Request,
    response: Response,
) -> SessionInfoResponse:
    """Verify FIDO2 assertion, issue strict 24h/12h non-sliding session, and email alert."""
    client_ip = _extract_client_ip(request)
    user_agent = _extract_user_agent(request)
    raw_token, session_info = verify_passkey_login(
        payload,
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


@router.get("/session", response_model=SessionInfoResponse)
def read_current_session(request: Request) -> SessionInfoResponse:
    """Return non-sliding session state (incl. `is_locked` and `requires_recovery_step_up`) or 401."""
    return validate_session_token(
        _extract_session_token(request),
        allow_locked=True,
        allow_unverified_recovery=True,
    )


@router.get("/recovery-codes/status", response_model=RecoveryCodeStatusResponse)
def read_recovery_code_status(request: Request) -> RecoveryCodeStatusResponse:
    """Return remaining recovery codes & break-glass status for the caller (allowed at recovery gate)."""
    session = validate_session_token(
        _extract_session_token(request),
        allow_locked=True,
        allow_unverified_recovery=True,
    )
    return get_recovery_code_status(session.user.id)


@router.post("/recovery-codes/regenerate", response_model=RecoveryCodesGeneratedResponse)
def regenerate_recovery_codes(
    session: SessionInfoResponse = Depends(get_current_session),
) -> RecoveryCodesGeneratedResponse:
    """Mint 8 fresh single-use cryptographic recovery codes (blocked during Restricted Recovery Mode)."""
    if session.is_restricted_recovery:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cannot regenerate recovery codes during Restricted Recovery Mode. Sign in with a Passkey first.",
        )
    return generate_recovery_codes_for_user(
        session.user.id,
        session.user.role,
        reason="user_regenerated",
    )


@router.post("/recovery/verify-code", response_model=SessionInfoResponse)
async def verify_recovery_code(
    payload: RecoveryStepUpVerifyPayload,
    request: Request,
    response: Response,
) -> SessionInfoResponse:
    """Complete mandatory second-layer verification for lost-passkey OTP recovery sessions."""
    try:
        return await verify_recovery_step_up(
            _extract_session_token(request),
            recovery_code=payload.recovery_code,
            turnstile_token=payload.turnstile_token,
            client_ip=_extract_client_ip(request),
            user_agent=_extract_user_agent(request),
        )
    except HTTPException as exc:
        if exc.status_code == status.HTTP_423_LOCKED:
            clear_session_cookie(response)
        raise


@router.post("/recovery/request-breakglass")
async def request_recovery_breakglass(
    request: Request,
    payload: BreakglassRequestCreate | None = None,
) -> dict[str, object]:
    """Queue a dual-control break-glass request and alert independent Super-Admins."""
    session = validate_session_token(
        _extract_session_token(request),
        allow_locked=True,
        allow_unverified_recovery=True,
    )
    return await request_breakglass_recovery(
        session,
        reason=payload.reason if payload else None,
        client_ip=_extract_client_ip(request),
        user_agent=_extract_user_agent(request),
    )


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
