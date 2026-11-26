"""Authenticated GRC workflow API endpoints for RemediateHQ."""

from __future__ import annotations

from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, Response, UploadFile
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, ValidationError

from app.core.config import get_settings

from app.api.routes.auth import get_current_session, require_roles
from app.schemas.grc import (
    ActiveSessionRead,
    AdminUserInviteRequest,
    AttachmentDownloadResponse,
    AuditLogRead,
    ControlCreate,
    ControlDetail,
    ControlTestExecuteRequest,
    ControlTestRead,
    ControlUpdateRequest,
    DashboardSummaryResponse,
    EvidenceItemRead,
    EvidenceReviewDecisionRequest,
    EvidenceSubmissionCreate,
    FindingCreateRequest,
    FindingRead,
    FindingRemediateRequest,
    FindingReopenRequest,
    FindingVerifyRequest,
    GovernanceStatusResponse,
    MultiModalIntakeRequest,
    NotificationEventRead,
    OwnerOverrideRequest,
    SessionInfoResponse,
    SuperAdminRoleUpdateRequest,
    UserSummary,
)
from app.services import grc_service
from app.services.session_service import (
    get_governance_status,
    invite_or_update_standard_user,
    list_all_sessions,
    list_directory_users,
    revoke_session_by_id,
    update_user_role_super_admin,
)

router = APIRouter(tags=["GRC Assurance Workflows"])


class TestExecutionResult(BaseModel):
    """Combined response returning the recorded effectiveness test and optional linked finding."""

    test: ControlTestRead
    created_finding: FindingRead | None = None


@router.get("/dashboard", response_model=DashboardSummaryResponse)
def read_dashboard(
    owner_id: UUID | None = Query(default=None),
    assessment_period: str | None = Query(default=None),
    status: str | None = Query(default=None),
    session: SessionInfoResponse = Depends(get_current_session),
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
    session: SessionInfoResponse = Depends(get_current_session),
) -> list[UserSummary]:
    """List PayBridge NG users (Control Owners only see themselves)."""
    users = list_directory_users()
    if session.user.role == "CONTROL_OWNER":
        return [u for u in users if u.id == session.user.id]
    return users


@router.get("/controls", response_model=list[ControlDetail])
def read_controls(
    domain: str | None = Query(default=None),
    effectiveness_status: str | None = Query(default=None),
    owner_id: UUID | None = Query(default=None),
    session: SessionInfoResponse = Depends(get_current_session),
) -> list[ControlDetail]:
    """List controls mapped to NIST CSF 2.0 (Control Owners see only their own)."""
    return grc_service.list_controls(
        session=session,
        domain=domain,
        effectiveness_status=effectiveness_status,
        owner_id=owner_id,
    )


@router.post("/controls", response_model=ControlDetail, status_code=201)
def register_control(
    payload: ControlCreate,
    session: SessionInfoResponse = Depends(get_current_session),
) -> ControlDetail:
    """Register a new security control."""
    return grc_service.create_control(payload, session)


@router.get("/evidence", response_model=list[EvidenceItemRead])
def read_evidence(
    status: str | None = Query(default=None),
    assessment_period: str | None = Query(default=None),
    owner_id: UUID | None = Query(default=None),
    session: SessionInfoResponse = Depends(get_current_session),
) -> list[EvidenceItemRead]:
    """List evidence items with version history (Control Owners see only their own)."""
    return grc_service.list_evidence_items(
        session=session,
        status_filter=status,
        assessment_period=assessment_period,
        owner_id=owner_id,
    )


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
    session: SessionInfoResponse = Depends(get_current_session),
) -> list[ControlTestRead]:
    """List executed control effectiveness tests (owners see tests of their own controls)."""
    return grc_service.list_control_tests(session)


@router.post("/testing", response_model=TestExecutionResult, status_code=201)
async def submit_control_test(
    payload: ControlTestExecuteRequest,
    session: SessionInfoResponse = Depends(get_current_session),
) -> TestExecutionResult:
    """Execute independent effectiveness test (SoD enforced) and raise linked finding if Ineffective."""
    test_rec, finding_rec = await grc_service.execute_control_test(payload, session)
    return TestExecutionResult(test=test_rec, created_finding=finding_rec)


@router.get("/findings", response_model=list[FindingRead])
def read_findings(
    status: str | None = Query(default=None),
    owner_id: UUID | None = Query(default=None),
    session: SessionInfoResponse = Depends(get_current_session),
) -> list[FindingRead]:
    """List findings and CAPAs (Control Owners see only their own)."""
    return grc_service.list_findings(session=session, status_filter=status, owner_id=owner_id)


@router.post("/findings", response_model=FindingRead, status_code=201)
async def raise_finding(
    payload: FindingCreateRequest,
    session: SessionInfoResponse = Depends(get_current_session),
) -> FindingRead:
    """Create a CAPA finding and trigger Admin & Owner notifications."""
    return await grc_service.create_finding(payload, session)


@router.post("/findings/{finding_id}/remediate", response_model=FindingRead)
def remediate_finding(
    finding_id: str,
    payload: FindingRemediateRequest,
    session: SessionInfoResponse = Depends(get_current_session),
) -> FindingRead:
    """Submit remediation proof for an Open or Reopened finding."""
    return grc_service.submit_finding_remediation(finding_id, payload, session)


@router.post("/findings/{finding_id}/verify", response_model=FindingRead)
async def verify_finding(
    finding_id: str,
    payload: FindingVerifyRequest,
    session: SessionInfoResponse = Depends(get_current_session),
) -> FindingRead:
    """Verify & close finding (SoD enforced) and automatically email submitter with solution."""
    return await grc_service.verify_and_close_finding(finding_id, payload, session)


@router.post("/findings/{finding_id}/reopen", response_model=FindingRead)
async def reopen_finding_route(
    finding_id: str,
    payload: FindingReopenRequest,
    session: SessionInfoResponse = Depends(get_current_session),
) -> FindingRead:
    """Reopen inadequately remediated finding (SoD enforced) with mandatory reason."""
    return await grc_service.reopen_finding(finding_id, payload, session)


@router.get("/notifications", response_model=list[NotificationEventRead])
def read_notifications(
    session: SessionInfoResponse = Depends(get_current_session),
) -> list[NotificationEventRead]:
    """List notification dispatch log (owners see only notifications addressed to them)."""
    return grc_service.list_notifications(session)


@router.get("/audit-logs", response_model=list[AuditLogRead])
def read_audit_logs(
    action: str | None = Query(default=None),
    target_type: str | None = Query(default=None),
    session: SessionInfoResponse = Depends(get_current_session),
) -> list[AuditLogRead]:
    """Return the read-only audit trail (owners see only their own actions)."""
    return grc_service.list_audit_logs(session, action_filter=action, target_type=target_type)


@router.get("/reports/export")
def export_report(
    type: Literal["evidence_index", "assurance_report"] = Query(default="assurance_report"),
    format: Literal["csv", "pdf"] = Query(default="csv"),
    owner_id: UUID | None = Query(default=None),
    assessment_period: str | None = Query(default=None),
    status: str | None = Query(default=None),
    session: SessionInfoResponse = Depends(get_current_session),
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


_SUBMISSION_TYPES = {"ENTRY", "ATTACHMENT", "LINK", "MULTI"}


async def _read_upload_limited(request: Request, file: UploadFile) -> bytes:
    """Read an uploaded file in chunks, enforcing the configured server-side size limit."""
    max_bytes = get_settings().MAX_UPLOAD_SIZE_MB * 1024 * 1024
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > max_bytes + 1024 * 1024:
        raise HTTPException(status_code=413, detail=f"File exceeds {get_settings().MAX_UPLOAD_SIZE_MB} MB limit.")
    buf = bytearray()
    try:
        while chunk := await file.read(64 * 1024):
            buf.extend(chunk)
            if len(buf) > max_bytes:
                raise HTTPException(
                    status_code=413,
                    detail=f"File exceeds {get_settings().MAX_UPLOAD_SIZE_MB} MB limit.",
                )
    finally:
        await file.close()
    return bytes(buf)


def _download_response(data: bytes, media_type: str, filename: str, sha256: str | None) -> Response:
    headers = {
        "Content-Disposition": f'attachment; filename="{filename}"',
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store, private",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Cross-Origin-Resource-Policy": "same-origin",
        "Referrer-Policy": "no-referrer",
        "X-Frame-Options": "DENY",
    }
    if sha256:
        headers["X-Content-SHA256"] = sha256
    return Response(content=data, media_type=media_type, headers=headers)


@router.post("/evidence/{evidence_id}/submissions/upload", response_model=EvidenceItemRead)
async def upload_evidence_file(
    evidence_id: str,
    request: Request,
    file: UploadFile = File(...),
    submission_type: str = Form(default="ATTACHMENT"),
    entry_notes: str | None = Form(default=None),
    external_link: str | None = Form(default=None),
    session: SessionInfoResponse = Depends(get_current_session),
) -> EvidenceItemRead:
    """Multipart upload of a real evidence file as version v(n+1); prior versions are retained."""
    if session.user.role not in ("CONTROL_OWNER", "ADMIN", "SUPER_ADMIN"):
        raise HTTPException(status_code=403, detail="Only the assigned Control Owner or an administrator can submit evidence.")
    if submission_type not in _SUBMISSION_TYPES:
        raise HTTPException(status_code=422, detail="Invalid submission_type.")
    data = await _read_upload_limited(request, file)
    try:
        payload = EvidenceSubmissionCreate(
            submission_type=submission_type,  # type: ignore[arg-type]
            entry_notes=entry_notes,
            external_link=external_link,
            original_filename=file.filename or "",
        )
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail="Invalid submission fields.") from exc
    return await run_in_threadpool(
        grc_service.submit_evidence_version,
        evidence_id,
        payload,
        session,
        upload_bytes=data,
        upload_content_type=file.content_type,
    )


@router.post("/findings/{finding_id}/remediate/upload", response_model=FindingRead)
async def upload_remediation_file(
    finding_id: str,
    request: Request,
    file: UploadFile = File(...),
    remediation_notes: str = Form(...),
    remediation_link: str | None = Form(default=None),
    session: SessionInfoResponse = Depends(get_current_session),
) -> FindingRead:
    """Multipart upload of corrective-action proof stored in private storage."""
    data = await _read_upload_limited(request, file)
    try:
        payload = FindingRemediateRequest(
            remediation_notes=remediation_notes,
            remediation_link=remediation_link,
            remediation_filename=file.filename or "",
        )
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail="Invalid remediation fields.") from exc
    return await run_in_threadpool(
        grc_service.submit_finding_remediation,
        finding_id,
        payload,
        session,
        upload_bytes=data,
        upload_content_type=file.content_type,
    )


@router.get("/evidence/{evidence_id}/versions/{version_number}/artifact")
def stream_protected_attachment_artifact(
    evidence_id: str,
    version_number: int,
    session: SessionInfoResponse = Depends(get_current_session),
) -> Response:
    """Stream the real stored bytes after RBAC/ownership authorization (403 is audited)."""
    data, media_type, filename, sha256 = grc_service.download_protected_attachment_bytes(
        evidence_id, version_number, session
    )
    return _download_response(data, media_type, filename, sha256)


@router.get("/findings/{finding_id}/remediation/artifact")
def stream_remediation_artifact(
    finding_id: str,
    session: SessionInfoResponse = Depends(get_current_session),
) -> Response:
    """Stream corrective-action proof bytes after authorization."""
    data, media_type, filename = grc_service.download_finding_remediation_bytes(finding_id, session)
    return _download_response(data, media_type, filename, None)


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
def super_admin_update_role(
    user_id: UUID,
    payload: SuperAdminRoleUpdateRequest,
    session: SessionInfoResponse = Depends(require_roles("SUPER_ADMIN")),
) -> RoleElevationResult:
    """Promote/demote any role and terminate prior sessions immediately."""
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
    """Return non-secret Turnstile, OTP, OAuth, and 12h/24h session retention posture."""
    return get_governance_status()

