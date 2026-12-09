"""Authenticated GRC workflow API endpoints for RemediateHQ."""

from __future__ import annotations

from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from pydantic import BaseModel

from app.api.routes.auth import _extract_client_ip, _extract_user_agent, get_current_session, require_roles
from app.schemas.grc import (
    ActiveSessionRead,
    AdminAttendanceResponse,
    AdminCalendarResponse,
    AdminDsarQueueResponse,
    AdminPresenceOverviewResponse,
    AdminRoomMessageCreate,
    AdminRoomMessageRead,
    AdminRoomOverviewResponse,
    AdminUserInviteRequest,
    AttachmentDownloadResponse,
    AuditLogRead,
    BreakglassDecisionRequest,
    BreakglassRequestRead,
    BreakglassVoucherResponse,
    CompromiseMonitoringOverviewResponse,
    CompromiseUnlockResponse,
    ContactAliasCreate,
    ContactAliasOverviewResponse,
    ContactAliasRead,
    ControlCreate,
    ControlDetail,
    ControlTestExecuteRequest,
    ControlTestRead,
    ControlUpdateRequest,
    DashboardSummaryResponse,
    DeleteAccountRequest,
    DeletePersonalDataRequest,
    DpoAssignmentRequest,
    DsarDecisionRequest,
    DsarExportRequestCreate,
    DsarRequestRead,
    EvidenceItemRead,
    EvidenceReviewDecisionRequest,
    EvidenceSubmissionCreate,
    FindingCreateRequest,
    FindingRead,
    FindingRemediateRequest,
    FindingReopenRequest,
    FindingVerifyRequest,
    GovernanceStatusResponse,
    InternalMessageCreate,
    InternalMessageRead,
    MessagesOverviewResponse,
    MultiModalIntakeRequest,
    NotificationEventRead,
    OwnerOverrideRequest,
    PrivacyConsentReceiptRead,
    PrivacyConsentSignRequest,
    ReportEmailRequest,
    ReportEmailResponse,
    RoleUpgradeDecisionRequest,
    RoleUpgradeRequestCreate,
    RoleUpgradeRequestRead,
    SessionInfoResponse,
    SuperAdminRoleUpdateRequest,
    UserPrivacyOverviewResponse,
    UserSummary,
)
from app.services import grc_service, privacy_service, role_request_service
from app.services.admin_room_service import (
    get_admin_room_overview,
    post_admin_room_message,
    toggle_admin_room_pin,
)
from app.services.message_service import (
    create_contact_alias,
    delete_contact_alias,
    get_contact_aliases_overview,
    get_messages_overview,
    mark_internal_message_read,
    send_internal_message,
)
from app.services.recovery_service import (
    decide_breakglass_request,
    get_compromise_monitoring_overview,
    issue_and_email_breakglass_voucher,
    trigger_compromise_lockdown,
    unlock_compromise_locked_account,
)
from app.services.session_service import (
    clear_session_cookie,
    get_admin_attendance_log,
    get_governance_status,
    invite_or_update_standard_user,
    list_admin_presence_records,
    list_all_sessions,
    list_directory_users,
    revoke_session_by_id,
    update_user_role_super_admin,
)

router = APIRouter(tags=["GRC Assurance Workflows"])


GRC_STAFF_ROLES: tuple[str, ...] = (
    "CONTROL_OWNER",
    "EVIDENCE_REVIEWER",
    "READ_ONLY_AUDITOR",
    "ADMIN",
    "SUPER_ADMIN",
)


class TestExecutionResult(BaseModel):
    """Combined response returning the recorded effectiveness test and optional linked finding."""

    test: ControlTestRead
    created_finding: FindingRead | None = None


@router.get("/dashboard", response_model=DashboardSummaryResponse)
def read_dashboard(
    owner_id: UUID | None = Query(default=None),
    assessment_period: str | None = Query(default=None),
    status: str | None = Query(default=None),
    session: SessionInfoResponse = Depends(require_roles(*GRC_STAFF_ROLES)),
) -> DashboardSummaryResponse:
    """Return pinned newest task, KPIs, filter metadata, and GRC posture."""
    return grc_service.get_dashboard_summary(
        session=session,
        owner_id=owner_id,
        assessment_period=assessment_period,
        status_filter=status,
    )


@router.get("/users", response_model=list[UserSummary])
def read_users(
    _session: SessionInfoResponse = Depends(require_roles(*GRC_STAFF_ROLES)),
) -> list[UserSummary]:
    """List PayBridge NG owners, reviewers, and admins (GRC staff only)."""
    return list_directory_users()


@router.get("/controls", response_model=list[ControlDetail])
def read_controls(
    domain: str | None = Query(default=None),
    effectiveness_status: str | None = Query(default=None),
    owner_id: UUID | None = Query(default=None),
    _session: SessionInfoResponse = Depends(require_roles(*GRC_STAFF_ROLES)),
) -> list[ControlDetail]:
    """List controls mapped to NIST CSF 2.0 with separate evidence & effectiveness states."""
    return grc_service.list_controls(
        domain=domain,
        effectiveness_status=effectiveness_status,
        owner_id=owner_id,
    )


@router.post("/controls", response_model=ControlDetail, status_code=201)
def register_control(
    payload: ControlCreate,
    session: SessionInfoResponse = Depends(require_roles(*GRC_STAFF_ROLES)),
) -> ControlDetail:
    """Register a new security control."""
    return grc_service.create_control(payload, session)


@router.get("/evidence", response_model=list[EvidenceItemRead])
def read_evidence(
    status: str | None = Query(default=None),
    assessment_period: str | None = Query(default=None),
    owner_id: UUID | None = Query(default=None),
    _session: SessionInfoResponse = Depends(require_roles(*GRC_STAFF_ROLES)),
) -> list[EvidenceItemRead]:
    """List evidence items with full immutable version history."""
    return grc_service.list_evidence_items(
        status_filter=status,
        assessment_period=assessment_period,
        owner_id=owner_id,
    )


@router.get("/cases/mine", response_model=list[EvidenceItemRead])
def read_my_submitted_cases(
    session: SessionInfoResponse = Depends(get_current_session),
) -> list[EvidenceItemRead]:
    """List intake cases submitted by the authenticated user."""
    return grc_service.list_my_submitted_cases(session)


@router.post("/intake", response_model=EvidenceItemRead, status_code=201)
async def create_intake_case(
    payload: MultiModalIntakeRequest,
    session: SessionInfoResponse = Depends(get_current_session),
) -> EvidenceItemRead:
    """Submit multi-modal intake / request, auto-assign owner, and trigger notifications."""
    return await grc_service.create_multimodal_intake(payload, session)


@router.patch("/intake/{evidence_id}/assign", response_model=EvidenceItemRead)
async def reassign_owner(
    evidence_id: str,
    payload: OwnerOverrideRequest,
    session: SessionInfoResponse = Depends(get_current_session),
) -> EvidenceItemRead:
    """Admin/Super-Admin manual override of auto-assigned task owner."""
    return await grc_service.override_evidence_owner(evidence_id, payload, session)


@router.post("/evidence/{evidence_id}/submissions", response_model=EvidenceItemRead)
def upload_evidence_version(
    evidence_id: str,
    payload: EvidenceSubmissionCreate,
    session: SessionInfoResponse = Depends(get_current_session),
) -> EvidenceItemRead:
    """Append replacement evidence version v(n+1) while retaining prior versions & comments."""
    return grc_service.submit_evidence_version(evidence_id, payload, session)


@router.post("/evidence/{evidence_id}/review", response_model=EvidenceItemRead)
async def submit_evidence_review(
    evidence_id: str,
    payload: EvidenceReviewDecisionRequest,
    session: SessionInfoResponse = Depends(get_current_session),
) -> EvidenceItemRead:
    """Record reviewer decision (SoD enforced; never auto-marks control Effective)."""
    return await grc_service.review_evidence_item(evidence_id, payload, session)


@router.get("/testing", response_model=list[ControlTestRead])
def read_control_tests(
    _session: SessionInfoResponse = Depends(require_roles(*GRC_STAFF_ROLES)),
) -> list[ControlTestRead]:
    """List executed control effectiveness tests."""
    return grc_service.list_control_tests()


@router.post("/testing", response_model=TestExecutionResult, status_code=201)
async def submit_control_test(
    payload: ControlTestExecuteRequest,
    session: SessionInfoResponse = Depends(require_roles(*GRC_STAFF_ROLES)),
) -> TestExecutionResult:
    """Execute independent effectiveness test (SoD enforced) and raise linked finding if Ineffective."""
    test_rec, finding_rec = await grc_service.execute_control_test(payload, session)
    return TestExecutionResult(test=test_rec, created_finding=finding_rec)


@router.get("/findings", response_model=list[FindingRead])
def read_findings(
    status: str | None = Query(default=None),
    owner_id: UUID | None = Query(default=None),
    _session: SessionInfoResponse = Depends(require_roles(*GRC_STAFF_ROLES)),
) -> list[FindingRead]:
    """List audit findings and CAPAs."""
    return grc_service.list_findings(status_filter=status, owner_id=owner_id)


@router.post("/findings", response_model=FindingRead, status_code=201)
async def raise_finding(
    payload: FindingCreateRequest,
    session: SessionInfoResponse = Depends(require_roles(*GRC_STAFF_ROLES)),
) -> FindingRead:
    """Create a CAPA finding and trigger Admin & Owner notifications."""
    return await grc_service.create_finding(payload, session)


@router.post("/findings/{finding_id}/remediate", response_model=FindingRead)
def remediate_finding(
    finding_id: str,
    payload: FindingRemediateRequest,
    session: SessionInfoResponse = Depends(require_roles(*GRC_STAFF_ROLES)),
) -> FindingRead:
    """Submit remediation proof for an Open or Reopened finding."""
    return grc_service.submit_finding_remediation(finding_id, payload, session)


@router.post("/findings/{finding_id}/verify", response_model=FindingRead)
async def verify_finding(
    finding_id: str,
    payload: FindingVerifyRequest,
    session: SessionInfoResponse = Depends(require_roles(*GRC_STAFF_ROLES)),
) -> FindingRead:
    """Verify & close finding (SoD enforced) and automatically email submitter with solution."""
    return await grc_service.verify_and_close_finding(finding_id, payload, session)


@router.post("/findings/{finding_id}/reopen", response_model=FindingRead)
async def reopen_finding_route(
    finding_id: str,
    payload: FindingReopenRequest,
    session: SessionInfoResponse = Depends(require_roles(*GRC_STAFF_ROLES)),
) -> FindingRead:
    """Reopen inadequately remediated finding (SoD enforced) with mandatory reason."""
    return await grc_service.reopen_finding(finding_id, payload, session)


@router.get("/notifications", response_model=list[NotificationEventRead])
def read_notifications(
    limit: int = Query(default=40, ge=1, le=100),
    session: SessionInfoResponse = Depends(get_current_session),
) -> list[NotificationEventRead]:
    """List role-scoped automated notification dispatch log (PII-redacted for standard users)."""
    return grc_service.list_notifications(session=session, limit=limit)


@router.get("/audit-logs", response_model=list[AuditLogRead])
def read_audit_logs(
    action: str | None = Query(default=None),
    target_type: str | None = Query(default=None),
    _session: SessionInfoResponse = Depends(require_roles(*GRC_STAFF_ROLES)),
) -> list[AuditLogRead]:
    """Return immutable read-only audit trail."""
    return grc_service.list_audit_logs(action_filter=action, target_type=target_type)


@router.get("/reports/export")
def export_report(
    type: Literal["evidence_index", "assurance_report"] = Query(default="assurance_report"),
    format: Literal["csv", "pdf"] = Query(default="csv"),
    owner_id: UUID | None = Query(default=None),
    assessment_period: str | None = Query(default=None),
    status: str | None = Query(default=None),
    session: SessionInfoResponse = Depends(require_roles(*GRC_STAFF_ROLES)),
) -> Response:
    """Export Evidence Index or Assurance Report (CSV/PDF) with 100% live DB parity."""
    payload_bytes, media_type, filename = grc_service.export_compliance_report(
        session=session,
        report_type=type,
        export_format=format,
        owner_id=owner_id,
        assessment_period=assessment_period,
        status_filter=status,
    )
    return Response(
        content=payload_bytes,
        media_type=media_type,
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
        },
    )


@router.post("/reports/email", response_model=ReportEmailResponse)
async def email_report(
    payload: ReportEmailRequest,
    session: SessionInfoResponse = Depends(get_current_session),
) -> ReportEmailResponse:
    """Email a live-filtered CSV or PDF compliance report as an attachment (RBAC, anti-relay & rate-limited)."""
    return await grc_service.email_compliance_report(payload, session)


@router.get(
    "/evidence/{evidence_id}/versions/{version_number}/download",
    response_model=AttachmentDownloadResponse,
)
def download_protected_attachment(
    evidence_id: str,
    version_number: int,
    session: SessionInfoResponse = Depends(get_current_session),
) -> AttachmentDownloadResponse:
    """Authorize attachment access or log ATTACHMENT_ACCESS_DENIED with 403."""
    return grc_service.authorize_attachment_download(evidence_id, version_number, session)


@router.get("/evidence/{evidence_id}/versions/{version_number}/artifact")
def stream_protected_attachment_artifact(
    evidence_id: str,
    version_number: int,
    session: SessionInfoResponse = Depends(get_current_session),
) -> Response:
    """Stream protected attachment bytes only after RBAC/owner authorization check."""
    payload_bytes, media_type, filename = grc_service.download_protected_attachment_bytes(
        evidence_id,
        version_number,
        session,
    )
    safe_header_name = filename.replace('"', "").replace("\r", "").replace("\n", "")
    return Response(
        content=payload_bytes,
        media_type=media_type,
        headers={
            "Content-Disposition": f'attachment; filename="{safe_header_name}"',
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "no-store",
        },
    )


@router.get("/admin/storage-health")
def get_admin_storage_health(
    session: SessionInfoResponse = Depends(require_roles("ADMIN", "SUPER_ADMIN")),
) -> dict[str, object]:
    """Return live Railway Persistent Volume health & stored file count (zero secrets)."""
    from app.services.storage_service import get_storage_health_snapshot

    return get_storage_health_snapshot()


@router.put("/controls/{control_id}", response_model=ControlDetail)
def update_control_metadata(
    control_id: str,
    payload: ControlUpdateRequest,
    session: SessionInfoResponse = Depends(require_roles("ADMIN", "SUPER_ADMIN")),
) -> ControlDetail:
    """Update control metadata (ADMIN / SUPER_ADMIN only; never alters effectiveness)."""
    return grc_service.update_control(control_id, payload, session)


@router.post("/admin/users", response_model=UserSummary, status_code=201)
def admin_invite_standard_user(
    payload: AdminUserInviteRequest,
    session: SessionInfoResponse = Depends(require_roles("ADMIN", "SUPER_ADMIN")),
) -> UserSummary:
    """Invite or update standard GRC roles (CONTROL_OWNER, EVIDENCE_REVIEWER, READ_ONLY_AUDITOR)."""
    user = invite_or_update_standard_user(
        email=payload.email,
        full_name=payload.full_name,
        role=payload.role,
        domain_specialty=payload.domain_specialty,
    )
    grc_service.record_external_audit_event(
        session=session,
        action="ADMIN_STANDARD_USER_ASSIGNED",
        target_type="user",
        target_id=str(user.id)[:40],
        summary=f"Assigned standard role {user.role} to {user.email}.",
    )
    return user


class RoleElevationResult(BaseModel):
    """Result of Super-Admin role change including count of invalidated prior sessions."""

    user: UserSummary
    revoked_sessions_count: int


@router.patch("/super-admin/users/{user_id}/role", response_model=RoleElevationResult)
async def super_admin_update_role(
    user_id: UUID,
    payload: SuperAdminRoleUpdateRequest,
    request: Request,
    response: Response,
    session: SessionInfoResponse = Depends(get_current_session),
) -> RoleElevationResult:
    """Promote/demote any role; triggers immediate Compromise Lockdown if attempted during Restricted Recovery Mode."""
    if session.is_restricted_recovery:
        await trigger_compromise_lockdown(
            session,
            reason=(
                f"Role-tampering attempt (requested role={payload.role} on user {user_id}) "
                f"during monitored passkey recovery session"
            ),
            audit_action="COMPROMISE_LOCKDOWN_ROLE_TAMPER",
            client_ip=_extract_client_ip(request),
            user_agent=_extract_user_agent(request),
        )
        clear_session_cookie(response)
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                "Compromise lockdown triggered: role modification attempted during Restricted Recovery Mode. "
                "Account locked, all sessions terminated, and independent Super-Admins alerted."
            ),
        )

    if session.user.role != "SUPER_ADMIN":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied. Required role: SUPER_ADMIN.",
        )

    updated, revoked_count = update_user_role_super_admin(
        target_user_id=user_id,
        new_role=payload.role,
        domain_specialty=payload.domain_specialty,
    )
    grc_service.record_external_audit_event(
        session=session,
        action="SUPER_ADMIN_ROLE_UPDATED",
        target_type="user",
        target_id=str(updated.id)[:40],
        summary=(
            f"Updated {updated.email} role to {updated.role}; "
            f"revoked {revoked_count} prior session(s)."
        ),
    )
    return RoleElevationResult(user=updated, revoked_sessions_count=revoked_count)


@router.get("/super-admin/compromise-monitoring", response_model=CompromiseMonitoringOverviewResponse)
def super_admin_compromise_monitoring(
    _session: SessionInfoResponse = Depends(require_roles("SUPER_ADMIN")),
) -> CompromiseMonitoringOverviewResponse:
    """Live Super-Admin Command Center board for active RESTRICTED_RECOVERY sessions & locked accounts."""
    return get_compromise_monitoring_overview()


@router.post(
    "/super-admin/users/{user_id}/recovery-breakglass",
    response_model=BreakglassVoucherResponse,
)
async def super_admin_issue_breakglass(
    user_id: UUID,
    send_email: bool = Query(default=True),
    session: SessionInfoResponse = Depends(require_roles("SUPER_ADMIN")),
) -> BreakglassVoucherResponse:
    """Dual-control Super-Admin approval: issue & email a 15-minute single-use break-glass voucher (SoD enforced)."""
    return await issue_and_email_breakglass_voucher(session, user_id, send_email=send_email)


@router.post(
    "/super-admin/breakglass-requests/{request_id}/decide",
    response_model=BreakglassVoucherResponse | BreakglassRequestRead,
)
async def super_admin_decide_breakglass_request(
    request_id: UUID,
    payload: BreakglassDecisionRequest,
    session: SessionInfoResponse = Depends(require_roles("SUPER_ADMIN")),
) -> BreakglassVoucherResponse | BreakglassRequestRead:
    """Approve (+ 1-click email voucher) or reject a pending dual-control break-glass request (SoD enforced)."""
    return await decide_breakglass_request(session, request_id, payload)


@router.post(
    "/super-admin/users/{user_id}/unlock-compromise",
    response_model=CompromiseUnlockResponse,
)
async def super_admin_unlock_compromise(
    user_id: UUID,
    session: SessionInfoResponse = Depends(require_roles("SUPER_ADMIN")),
) -> CompromiseUnlockResponse:
    """Independent Super-Admin unlock for a compromise-locked account (SoD enforced)."""
    return await unlock_compromise_locked_account(session, user_id)


@router.get("/super-admin/sessions", response_model=list[ActiveSessionRead])
def super_admin_list_sessions(
    _session: SessionInfoResponse = Depends(require_roles("SUPER_ADMIN")),
) -> list[ActiveSessionRead]:
    """List server-side sessions for Super-Admin inspection & kill-switch."""
    return list_all_sessions()


@router.delete("/super-admin/sessions/{session_id}", response_model=ActiveSessionRead)
def super_admin_revoke_session(
    session_id: UUID,
    session: SessionInfoResponse = Depends(require_roles("SUPER_ADMIN")),
) -> ActiveSessionRead:
    """Force-terminate an active user or admin session (kill-switch)."""
    revoked = revoke_session_by_id(session_id)
    grc_service.record_external_audit_event(
        session=session,
        action="SESSION_REVOKED_KILLSWITCH",
        target_type="user_session",
        target_id=str(session_id)[:40],
        summary=f"Super-Admin terminated session for {revoked.user_email} ({revoked.user_role}).",
    )
    return revoked


@router.get("/super-admin/governance", response_model=GovernanceStatusResponse)
def super_admin_governance_status(
    _session: SessionInfoResponse = Depends(require_roles("SUPER_ADMIN")),
) -> GovernanceStatusResponse:
    """Return non-secret Turnstile, OTP, Passkey/WebAuthn, and 12h/24h session retention posture."""
    return get_governance_status()


@router.get("/admin/presence", response_model=AdminPresenceOverviewResponse)
def admin_presence_overview(
    session: SessionInfoResponse = Depends(require_roles("ADMIN", "SUPER_ADMIN")),
) -> AdminPresenceOverviewResponse:
    """Live online presence badges, movement stream, and corner login/logout banner feed."""
    return list_admin_presence_records(session, grc_service.list_audit_logs())


@router.get("/admin/attendance", response_model=AdminAttendanceResponse)
def admin_own_attendance_log(
    session: SessionInfoResponse = Depends(require_roles("ADMIN", "SUPER_ADMIN")),
) -> AdminAttendanceResponse:
    """In-app attendance log (login/logout timestamps, hours, key actions) for caller only."""
    return get_admin_attendance_log(session, grc_service.list_audit_logs())


@router.get("/admin/calendar", response_model=AdminCalendarResponse)
def admin_work_and_deadline_calendar(
    year: int | None = Query(default=None, ge=2020, le=2100),
    month: int | None = Query(default=None, ge=1, le=12),
    session: SessionInfoResponse = Depends(require_roles("ADMIN", "SUPER_ADMIN")),
) -> AdminCalendarResponse:
    """Monthly Work & Deadline Calendar for Admins and Super-Admins."""
    return grc_service.get_admin_calendar(session, year=year, month=month)


@router.get("/messages", response_model=MessagesOverviewResponse)
def read_internal_messages(
    session: SessionInfoResponse = Depends(get_current_session),
) -> MessagesOverviewResponse:
    """List caller's internal inbox, sent messages, unread count, and role-scoped allowed recipients."""
    return get_messages_overview(session)


@router.post("/messages", response_model=InternalMessageRead, status_code=201)
async def create_internal_message(
    payload: InternalMessageCreate,
    session: SessionInfoResponse = Depends(get_current_session),
) -> InternalMessageRead:
    """Send an anti-spam rate-limited internal message and alert the recipient by email."""
    return await send_internal_message(session, payload)


@router.patch("/messages/{message_id}/read", response_model=InternalMessageRead)
def mark_message_read(
    message_id: UUID,
    session: SessionInfoResponse = Depends(get_current_session),
) -> InternalMessageRead:
    """Mark an inbox message as read (403 Forbidden for non-recipients)."""
    return mark_internal_message_read(session, message_id)


@router.get("/admin/contact-aliases", response_model=ContactAliasOverviewResponse)
def read_contact_aliases(
    _session: SessionInfoResponse = Depends(require_roles("ADMIN", "SUPER_ADMIN")),
) -> ContactAliasOverviewResponse:
    """List linked @paybridge.ng contact aliases and auto-detected name-matched suggestions."""
    return get_contact_aliases_overview()


@router.post("/admin/contact-aliases", response_model=ContactAliasRead, status_code=201)
def link_contact_alias(
    payload: ContactAliasCreate,
    session: SessionInfoResponse = Depends(require_roles("ADMIN", "SUPER_ADMIN")),
) -> ContactAliasRead:
    """Link a fictitious or secondary email alias to a real primary user account."""
    return create_contact_alias(session, payload)


@router.delete("/admin/contact-aliases/{alias_id}")
def unlink_contact_alias(
    alias_id: UUID,
    session: SessionInfoResponse = Depends(require_roles("ADMIN", "SUPER_ADMIN")),
) -> dict[str, str]:
    """Unlink a contact alias."""
    return delete_contact_alias(session, alias_id)


@router.get("/admin/room", response_model=AdminRoomOverviewResponse)
def read_admin_command_room(
    session: SessionInfoResponse = Depends(require_roles("ADMIN", "SUPER_ADMIN")),
) -> AdminRoomOverviewResponse:
    """Admin & Super-Admin Command Room: pinned notes, live chat, and automated per-person progress tracker."""
    return get_admin_room_overview(session)


@router.post("/admin/room/messages", response_model=AdminRoomMessageRead, status_code=201)
def create_admin_room_message(
    payload: AdminRoomMessageCreate,
    session: SessionInfoResponse = Depends(require_roles("ADMIN", "SUPER_ADMIN")),
) -> AdminRoomMessageRead:
    """Post a chat message or pinned note in the Admin Command Room."""
    return post_admin_room_message(session, payload)


@router.patch("/admin/room/messages/{message_id}/pin", response_model=AdminRoomMessageRead)
def pin_toggle_admin_room_message(
    message_id: UUID,
    session: SessionInfoResponse = Depends(require_roles("ADMIN", "SUPER_ADMIN")),
) -> AdminRoomMessageRead:
    """Pin or unpin an operational note in the Admin Command Room."""
    return toggle_admin_room_pin(session, message_id)


@router.get("/privacy/overview", response_model=UserPrivacyOverviewResponse)
async def read_user_privacy_overview(
    session: SessionInfoResponse = Depends(get_current_session),
) -> UserPrivacyOverviewResponse:
    """Return user's Data Use & Privacy Agreement receipt and DSAR export history."""
    return privacy_service.get_user_privacy_overview(session)


@router.post("/privacy/consent", response_model=PrivacyConsentReceiptRead, status_code=201)
def sign_user_privacy_consent(
    payload: PrivacyConsentSignRequest,
    request: Request,
    session: SessionInfoResponse = Depends(get_current_session),
) -> PrivacyConsentReceiptRead:
    """Digitally sign the RemediateHQ Data Use & Privacy Agreement (v1.0)."""
    return privacy_service.sign_privacy_agreement(
        session,
        payload,
        client_ip=_extract_client_ip(request),
        user_agent=_extract_user_agent(request),
    )


@router.get("/privacy/consent/receipt.pdf")
def download_privacy_consent_receipt_pdf(
    session: SessionInfoResponse = Depends(get_current_session),
) -> Response:
    """Download a formatted, printable PDF receipt for the caller's signed Data Use & Privacy Agreement."""
    filename, pdf_bytes = privacy_service.generate_privacy_consent_receipt_pdf(session)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "no-store",
        },
    )


@router.post("/privacy/dsar/export", response_model=DsarRequestRead, status_code=201)
async def submit_dsar_export_request(
    payload: DsarExportRequestCreate,
    session: SessionInfoResponse = Depends(get_current_session),
) -> DsarRequestRead:
    """Request verified personal data export; immediately alerts all Super-Admins & DPOs."""
    return await privacy_service.request_data_export(session, payload)


@router.get("/privacy/dsar/{request_id}/download")
def download_dsar_export_package(
    request_id: UUID,
    session: SessionInfoResponse = Depends(get_current_session),
) -> Response:
    """Authenticated .zip folder download of caller's approved 7-day data bundle; stops daily reminders."""
    zip_filename, zip_bytes, _ = privacy_service.download_released_dsar_data(session, request_id)
    return Response(
        content=zip_bytes,
        media_type="application/zip",
        headers={
            "Content-Disposition": f'attachment; filename="{zip_filename}"',
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "no-store",
        },
    )


@router.post("/privacy/delete-data")
async def erase_my_personal_data(
    payload: DeletePersonalDataRequest,
    session: SessionInfoResponse = Depends(get_current_session),
) -> dict[str, object]:
    """Verified erasure of caller's personal messages and optional profile metadata."""
    return await privacy_service.delete_my_personal_data(session, payload)


@router.post("/privacy/delete-account")
async def erase_my_account_permanently(
    payload: DeleteAccountRequest,
    response: Response,
    session: SessionInfoResponse = Depends(get_current_session),
) -> dict[str, str]:
    """Verified permanent account deletion with pseudonymization preserving GRC audit logs."""
    result = await privacy_service.delete_my_account(session, payload)
    clear_session_cookie(response)
    return result


@router.get("/admin/dsar", response_model=AdminDsarQueueResponse)
def read_admin_dsar_queue(
    session: SessionInfoResponse = Depends(get_current_session),
) -> AdminDsarQueueResponse:
    """List DSAR queue: read-only for ADMINs, actionable for SUPER_ADMIN & designated DPOs."""
    return privacy_service.get_admin_dsar_queue(session)


@router.post("/admin/dsar/{request_id}/decide", response_model=DsarRequestRead)
async def decide_admin_dsar_request(
    request_id: UUID,
    payload: DsarDecisionRequest,
    session: SessionInfoResponse = Depends(get_current_session),
) -> DsarRequestRead:
    """Super-Admin or designated DPO approves/releases 7-day data export or rejects with reason."""
    return await privacy_service.decide_dsar_export(session, request_id, payload)


@router.patch("/super-admin/users/{user_id}/dpo", response_model=UserSummary)
async def toggle_user_dpo_designation(
    user_id: UUID,
    payload: DpoAssignmentRequest,
    session: SessionInfoResponse = Depends(require_roles("SUPER_ADMIN")),
) -> UserSummary:
    """Super-Admin assigns or revokes Data Protection Officer (DPO) approval authority."""
    return await privacy_service.set_user_dpo_status(session, user_id, payload.is_dpo)


@router.get("/access-requests/mine", response_model=list[RoleUpgradeRequestRead])
def read_my_access_requests(
    session: SessionInfoResponse = Depends(get_current_session),
) -> list[RoleUpgradeRequestRead]:
    """List role upgrade requests submitted by caller."""
    return role_request_service.list_my_role_requests(session)


@router.post("/access-requests", response_model=RoleUpgradeRequestRead, status_code=201)
async def submit_access_upgrade_request(
    payload: RoleUpgradeRequestCreate,
    session: SessionInfoResponse = Depends(get_current_session),
) -> RoleUpgradeRequestRead:
    """Submit a self-service GRC role upgrade request."""
    return await role_request_service.create_role_upgrade_request(session, payload)


@router.get("/admin/access-requests", response_model=list[RoleUpgradeRequestRead])
def read_admin_access_requests(
    session: SessionInfoResponse = Depends(require_roles("ADMIN", "SUPER_ADMIN")),
) -> list[RoleUpgradeRequestRead]:
    """List all role upgrade requests with per-row decision permissions."""
    return role_request_service.list_admin_role_requests(session)


@router.post("/admin/access-requests/{request_id}/decide", response_model=RoleUpgradeRequestRead)
async def decide_admin_access_request(
    request_id: UUID,
    payload: RoleUpgradeDecisionRequest,
    session: SessionInfoResponse = Depends(require_roles("ADMIN", "SUPER_ADMIN")),
) -> RoleUpgradeRequestRead:
    """Approve (promotes + revokes old sessions) or decline a pending role upgrade request."""
    return await role_request_service.decide_role_upgrade_request(session, request_id, payload)
