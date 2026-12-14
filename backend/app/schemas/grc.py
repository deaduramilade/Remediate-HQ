"""Pydantic v2 domain and authentication schemas enforcing RemediateHQ invariants."""

from datetime import date, datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

UserRole = Literal[
    "USER",
    "CONTROL_OWNER",
    "EVIDENCE_REVIEWER",
    "READ_ONLY_AUDITOR",
    "ADMIN",
    "SUPER_ADMIN",
]

AuthProvider = Literal["EMAIL_OTP", "PASSKEY"]

ControlDomain = Literal[
    "Access Management",
    "Asset Management",
    "Backups",
    "Incident Handling",
    "Governance",
]

EvidenceStatus = Literal[
    "Requested",
    "Submitted",
    "Under Review",
    "Accepted",
    "Rejected",
    "Expired",
]

SubmissionType = Literal["ENTRY", "ATTACHMENT", "LINK", "MULTI"]
EffectivenessStatus = Literal["Not Assessed", "Effective", "Ineffective"]
FindingSeverity = Literal["Low", "Medium", "High", "Critical"]
FindingStatus = Literal["Open", "Remediation Submitted", "Closed", "Reopened"]

NotificationTriggerType = Literal[
    "NEW_CASE_ASSIGNED",
    "TASK_DESIGNATED_TO_OWNER",
    "CASE_COMPLETED_WITH_SOLUTION",
    "EVIDENCE_REJECTED",
    "FINDING_REOPENED",
]


class HealthResponse(BaseModel):
    """Non-sensitive service health & compliance posture metadata."""

    status: Literal["ok"]
    platform: str
    tenant_context: str
    environment: str
    timestamp_utc: datetime


class OtpRequestPayload(BaseModel):
    """Passwordless Email OTP request payload requiring a Turnstile challenge token."""

    email: str = Field(..., min_length=5, max_length=255)
    turnstile_token: str = Field(..., min_length=1, max_length=4096)
    full_name: str | None = Field(default=None, max_length=150)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if "@" not in cleaned or "." not in cleaned.split("@")[-1]:
            raise ValueError("Provide a valid email address.")
        return cleaned


class OtpRequestResponse(BaseModel):
    """Non-leaky OTP dispatch acknowledgment (optional dev_otp_preview ONLY in local sandbox)."""

    status: Literal["otp_sent"]
    masked_email: str
    expires_in_seconds: int
    rate_limit_remaining: int
    message: str
    dev_otp_preview: str | None = None


class OtpVerifyPayload(BaseModel):
    """6-digit Email OTP verification payload."""

    email: str = Field(..., min_length=5, max_length=255)
    otp_code: str = Field(..., min_length=6, max_length=6)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.strip().lower()

    @field_validator("otp_code")
    @classmethod
    def validate_six_digits(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) != 6 or not cleaned.isdigit():
            raise ValueError("OTP code must be exactly 6 numeric digits.")
        return cleaned


class AuthenticatedUserRead(BaseModel):
    """Authenticated user profile exposed inside session payload."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: str
    full_name: str
    role: UserRole
    domain_specialty: str | None = None
    sound_enabled: bool = True
    email_login_alerts: bool = True
    email_task_alerts: bool = True
    admin_presence_banners: bool = True
    requires_passkey_enrollment: bool = False
    compromise_locked: bool = False
    compromise_locked_at: datetime | None = None
    compromise_lock_reason: str | None = None
    is_dpo: bool = False
    privacy_consent_version: str | None = None
    privacy_consent_signed_at: datetime | None = None
    requires_privacy_consent: bool = False


class UserSummary(BaseModel):
    """Directory entry for PayBridge NG owners, reviewers, and admins."""

    id: UUID
    email: str
    full_name: str
    role: UserRole
    domain_specialty: str | None = None
    is_dpo: bool = False
    aliases: list[str] = Field(default_factory=list)


class SessionInfoResponse(BaseModel):
    """Strict non-sliding session state returned to the frontend."""

    session_id: UUID
    user: AuthenticatedUserRead
    auth_provider: AuthProvider
    created_at: datetime
    expires_at: datetime
    ttl_policy_hours: int
    remaining_seconds: int
    is_non_sliding: bool = True
    lock_policy_minutes: int = 0
    lock_at: datetime | None = None
    lock_remaining_seconds: int = 0
    is_locked: bool = False
    auth_event: Literal["sign_in", "sign_up"] = "sign_in"
    auth_email_status: Literal["sent", "queued_sandbox", "skipped_by_preference", "failed"] | None = None
    is_otp_recovery: bool = False
    is_restricted_recovery: bool = False
    recovery_step_up_verified: bool = True
    requires_recovery_step_up: bool = False
    recovery_failed_attempts: int = 0
    recovery_max_attempts: int = 5


class AccountSettingsUpdatePayload(BaseModel):
    """Self-service profile & notification preference update (role/email strictly immutable)."""

    model_config = ConfigDict(extra="forbid")

    full_name: str | None = Field(default=None, min_length=2, max_length=150)
    sound_enabled: bool | None = None
    email_login_alerts: bool | None = None
    email_task_alerts: bool | None = None
    admin_presence_banners: bool | None = None

    @field_validator("full_name")
    @classmethod
    def sanitize_full_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = "".join(ch for ch in value if ch.isprintable()).strip()
        cleaned = " ".join(cleaned.split())
        if any(bad in cleaned for bad in ("<", ">", "{", "}")):
            raise ValueError("Display name cannot contain HTML or brace characters.")
        if len(cleaned) < 2:
            raise ValueError("Display name must be at least 2 characters.")
        if len(cleaned) > 150:
            raise ValueError("Display name must not exceed 150 characters.")
        return cleaned


class UserSessionSummaryRead(BaseModel):
    """Personal login session entry exposed strictly to the owning user."""

    session_id: UUID
    auth_provider: AuthProvider
    created_at: datetime
    expires_at: datetime
    last_seen_at: datetime | None = None
    current_route: str | None = None
    current_activity: str | None = None
    client_ip: str | None = None
    user_agent: str | None = None
    device_summary: str = "Web Client"
    ttl_policy_hours: int
    remaining_seconds: int
    lock_policy_minutes: int = 0
    lock_remaining_seconds: int = 0
    is_locked: bool = False
    is_restricted_recovery: bool = False
    recovery_step_up_verified: bool = True
    is_revoked: bool = False
    revoked_at: datetime | None = None
    is_current: bool = False


PresenceEventType = Literal["heartbeat", "active_input", "static_tick", "away_flush", "tab_close"]


class PresenceHeartbeatPayload(BaseModel):
    """Authenticated route/activity heartbeat for live presence & admin work-time tracking."""

    current_route: str = Field(default="/dashboard", max_length=120)
    current_activity: str | None = Field(default=None, max_length=160)
    event_type: PresenceEventType = "heartbeat"
    client_elapsed_seconds: int | None = Field(default=None, ge=0, le=300)


class PresenceHeartbeatResponse(BaseModel):
    """Confirmation returned by presence heartbeat."""

    ok: bool = True
    last_seen_at: datetime
    current_route: str
    current_activity: str
    worked_seconds: int = 0
    credited_seconds: int = 0
    event_type: PresenceEventType = "heartbeat"


class DailyWorkHoursRead(BaseModel):
    """Per-day WAT work summary scoped strictly to the owning admin."""

    date: str
    worked_seconds: int
    worked_hours: float
    session_count: int


class AdminWorkTimeResponse(BaseModel):
    """Private active work-time summary visible only inside an admin's own profile."""

    user_id: UUID
    current_session_seconds: int
    today_seconds: int
    last_7_days_seconds: int
    total_seconds: int
    today_hours: float
    last_7_days_hours: float
    total_hours: float
    active_sessions_count: int
    tracked_sessions_count: int
    current_route: str | None = None
    last_seen_at: datetime | None = None
    daily_hours: list[DailyWorkHoursRead] = Field(default_factory=list)


class AdminMovementRead(BaseModel):
    """Recent immutable workflow action snippet shown to fellow admins/super-admins."""

    action: str
    target_type: str
    target_id: str
    summary: str
    created_at: datetime
    actor_name: str | None = None
    actor_role: str | None = None


class AdminPresenceMemberRead(BaseModel):
    """Live presence entry for an Admin / Super-Admin peer (excludes private work hours)."""

    user_id: UUID
    full_name: str
    email: str
    role: Literal["ADMIN", "SUPER_ADMIN"]
    domain_specialty: str | None = None
    status: Literal["online", "locked", "offline"]
    is_online: bool
    is_self: bool = False
    current_route: str | None = None
    current_activity: str | None = None
    last_seen_at: datetime | None = None
    active_sessions: int = 0
    recent_movements: list[AdminMovementRead] = Field(default_factory=list)


class AdminPresenceBannerEventRead(BaseModel):
    """Compact login/logout notification event broadcast exclusively to signed-in admins."""

    event_id: str
    admin_id: UUID
    admin_name: str
    admin_role: Literal["ADMIN", "SUPER_ADMIN"]
    event_type: Literal["login", "logout"]
    auth_provider: str | None = None
    occurred_at: datetime


class AdminPresenceOverviewResponse(BaseModel):
    """Live collaboration & presence overview shared across ADMIN & SUPER_ADMIN views."""

    online_count: int
    locked_count: int
    total_admins: int
    admins: list[AdminPresenceMemberRead]
    activity_heatmap: list[int] = Field(default_factory=list)
    recent_flow: list[AdminMovementRead] = Field(default_factory=list)
    recent_auth_events: list[AdminPresenceBannerEventRead] = Field(default_factory=list)


class AdminAttendanceEntryRead(BaseModel):
    """Single login/logout attendance record with active hours and key workflow actions."""

    session_id: UUID
    auth_provider: AuthProvider
    login_at: datetime
    logout_at: datetime | None = None
    last_seen_at: datetime | None = None
    status: Literal["active", "locked", "logged_out", "expired"]
    worked_seconds: int
    worked_hours: float
    wall_duration_seconds: int
    device_summary: str
    client_ip: str | None = None
    current_route: str | None = None
    key_actions: list[AdminMovementRead] = Field(default_factory=list)


class AdminAttendanceResponse(BaseModel):
    """Private in-app admin attendance ledger scoped strictly to the requesting admin."""

    admin_id: UUID
    admin_name: str
    admin_role: Literal["ADMIN", "SUPER_ADMIN"]
    total_sessions: int
    total_worked_seconds: int
    total_worked_hours: float
    entries: list[AdminAttendanceEntryRead]


class AdminCalendarEventRead(BaseModel):
    """Work session (own only) or compliance/CAPA deadline entry for the admin calendar."""

    id: str
    date: str
    category: Literal["work_session", "evidence_due", "evidence_expiry", "capa_due", "milestone"]
    title: str
    subtitle: str
    status: str
    severity: str | None = None
    href: str
    hours_worked: float | None = None


class AdminCalendarResponse(BaseModel):
    """Monthly Work & Deadline Calendar payload for Admin / Super-Admin planning."""

    year: int
    month: int
    month_label: str
    events: list[AdminCalendarEventRead]


class ResumeSessionPayload(BaseModel):
    """Cloudflare Turnstile token required to resume a locked session."""

    turnstile_token: str = Field(..., min_length=1, max_length=4096)


class PasskeyRegistrationOptionsRequest(BaseModel):
    """Request WebAuthn passkey registration challenge for the signed-in user."""

    device_name: str | None = Field(default=None, max_length=120)


class PasskeyRegistrationOptionsResponse(BaseModel):
    """Single-use WebAuthn attestation challenge & PublicKeyCredentialCreationOptions."""

    challenge_id: str
    public_key: dict[str, Any]


class PasskeyRegistrationVerifyPayload(BaseModel):
    """Signed WebAuthn attestation payload returned by navigator.credentials.create()."""

    model_config = ConfigDict(extra="forbid")

    challenge_id: str = Field(..., min_length=8, max_length=128)
    credential_id: str = Field(..., min_length=8, max_length=512)
    client_data_json: str = Field(..., min_length=16, max_length=8192)
    attestation_object: str = Field(..., min_length=16, max_length=16384)
    device_name: str | None = Field(default=None, max_length=120)
    transports: list[str] = Field(default_factory=list)


class PasskeyCredentialRead(BaseModel):
    """Registered FIDO2/WebAuthn passkey summary visible only to the owning user."""

    id: UUID
    credential_id: str
    device_name: str
    transports: list[str] = Field(default_factory=list)
    sign_count: int = 0
    created_at: datetime
    last_used_at: datetime | None = None
    recovery_codes: list[str] | None = None


class PasskeyLoginOptionsRequest(BaseModel):
    """Turnstile-gated request for WebAuthn passwordless sign-in challenge."""

    turnstile_token: str = Field(..., min_length=1, max_length=4096)
    email: str | None = Field(default=None, max_length=255)


class PasskeyLoginOptionsResponse(BaseModel):
    """Single-use WebAuthn assertion challenge & PublicKeyCredentialRequestOptions."""

    challenge_id: str
    public_key: dict[str, Any]


class PasskeyLoginVerifyPayload(BaseModel):
    """Signed WebAuthn assertion payload returned by navigator.credentials.get()."""

    model_config = ConfigDict(extra="forbid")

    challenge_id: str = Field(..., min_length=8, max_length=128)
    credential_id: str = Field(..., min_length=8, max_length=512)
    client_data_json: str = Field(..., min_length=16, max_length=8192)
    authenticator_data: str = Field(..., min_length=16, max_length=8192)
    signature: str = Field(..., min_length=16, max_length=4096)
    user_handle: str | None = Field(default=None, max_length=512)


class LogoutResponse(BaseModel):
    """Confirmation of server-side session revocation."""

    status: Literal["logged_out"]
    revoked_session_id: UUID
    revoked_at: datetime


class ControlCreate(BaseModel):
    """Payload to register a new security control with NIST CSF 2.0 mapping."""

    id: str | None = Field(default=None, min_length=3, max_length=20, examples=["CTL-16"])
    title: str = Field(..., min_length=5, max_length=200)
    domain: ControlDomain
    objective: str = Field(..., min_length=10)
    owner_id: UUID
    review_frequency: str = Field(..., min_length=3, max_length=40)
    regulatory_reference: str = Field(..., min_length=3, max_length=200)
    nist_csf_code: str = Field(..., min_length=3, max_length=30)
    nist_mapping_explanation: str = Field(..., min_length=10)


class ControlRead(BaseModel):
    """Read schema explicitly separating evidence_status from effectiveness_status."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    title: str
    domain: str
    objective: str
    owner_id: UUID
    review_frequency: str
    regulatory_reference: str
    nist_csf_code: str
    nist_mapping_explanation: str
    evidence_status: EvidenceStatus
    effectiveness_status: EffectivenessStatus
    created_at: datetime


class ControlDetail(ControlRead):
    """Enriched control row with responsible owner identity."""

    owner_name: str
    owner_email: str


class EvidenceVersionRead(BaseModel):
    """Immutable version snapshot preserving prior submissions & rejection reasons."""

    id: UUID
    evidence_id: str
    version_number: int
    submission_type: SubmissionType
    entry_notes: str | None = None
    external_link: str | None = None
    storage_key: str | None = None
    original_filename: str | None = None
    submitted_by: UUID
    submitted_by_name: str
    submitted_at: datetime
    review_decision: Literal["Accepted", "Rejected"] | None = None
    reviewer_id: UUID | None = None
    reviewer_name: str | None = None
    reviewer_comment: str | None = None
    reviewed_at: datetime | None = None


class EvidenceItemRead(BaseModel):
    """Evidence request & multi-modal submission record with retained version stack."""

    id: str
    control_id: str
    control_title: str
    nist_csf_code: str
    domain: str
    title: str
    description: str
    assessment_period: str
    requested_by: UUID
    requested_by_name: str
    owner_id: UUID
    owner_name: str
    due_date: date
    expiry_date: date | None = None
    status: EvidenceStatus
    current_version: int
    is_expired: bool
    versions: list[EvidenceVersionRead]
    created_at: datetime


class MultiModalIntakeRequest(BaseModel):
    """Create a new evidence request / case with auto-assignment & optional initial artifacts."""

    control_id: str | None = Field(default=None, min_length=3, max_length=20)
    domain: ControlDomain | None = None
    title: str = Field(..., min_length=5, max_length=200)
    description: str = Field(..., min_length=10)
    assessment_period: str = Field(..., min_length=3, max_length=30)
    due_date: date
    submission_type: SubmissionType | None = None
    entry_notes: str | None = None
    external_link: str | None = None
    original_filename: str | None = Field(default=None, max_length=255)
    attachment_content_base64: str | None = None
    attachment_mime_type: str | None = Field(default=None, max_length=120)
    preferred_owner_id: UUID | None = None


class OwnerOverrideRequest(BaseModel):
    """Admin manual override of auto-assigned owner."""

    new_owner_id: UUID
    reason: str = Field(..., min_length=5, max_length=1000)


class EvidenceSubmissionCreate(BaseModel):
    """Owner replacement or initial submission appended as v(n+1) without overwriting prior history."""

    submission_type: SubmissionType
    entry_notes: str | None = None
    external_link: str | None = None
    original_filename: str | None = Field(default=None, max_length=255)
    attachment_content_base64: str | None = None
    attachment_mime_type: str | None = Field(default=None, max_length=120)

    @model_validator(mode="after")
    def require_at_least_one_modality(self) -> "EvidenceSubmissionCreate":
        has_entry = bool(self.entry_notes and self.entry_notes.strip())
        has_link = bool(self.external_link and self.external_link.strip())
        has_file = bool(self.original_filename and self.original_filename.strip())
        if not (has_entry or has_link or has_file):
            raise ValueError(
                "Provide at least one submission artifact: structured notes, attachment filename, or https:// link."
            )
        return self


class EvidenceReviewDecisionRequest(BaseModel):
    """Reviewer status update requiring a written reason on rejection."""

    status: Literal["Under Review", "Accepted", "Rejected"]
    reviewer_comment: str | None = Field(default=None, max_length=2000)

    @model_validator(mode="after")
    def require_comment_on_rejection(self) -> "EvidenceReviewDecisionRequest":
        if self.status == "Rejected" and (
            not self.reviewer_comment or not self.reviewer_comment.strip()
        ):
            raise ValueError("A written reviewer_comment is mandatory when rejecting evidence.")
        return self


class EvidenceReviewRequest(BaseModel):
    """Legacy compatible reviewer decision schema requiring a written reason when rejecting."""

    decision: Literal["Accepted", "Rejected"]
    reviewer_comment: str | None = Field(default=None, max_length=2000)

    @model_validator(mode="after")
    def require_comment_on_rejection(self) -> "EvidenceReviewRequest":
        if self.decision == "Rejected" and (
            not self.reviewer_comment or not self.reviewer_comment.strip()
        ):
            raise ValueError("A written reviewer_comment is mandatory when rejecting evidence.")
        return self


class ControlTestCreate(BaseModel):
    """Dedicated effectiveness test submission schema."""

    control_id: str = Field(..., min_length=3, max_length=20)
    evidence_id: str | None = Field(default=None, max_length=20)
    test_procedure: str = Field(..., min_length=10)
    sample_examined: str = Field(..., min_length=5)
    expected_result: str = Field(..., min_length=5)
    actual_result: str = Field(..., min_length=5)
    conclusion: Literal["Effective", "Ineffective"]


class ControlTestExecuteRequest(ControlTestCreate):
    """Dedicated testing submission with optional automatic linked CAPA finding creation."""

    auto_create_finding: bool = True
    finding_title: str | None = Field(default=None, max_length=200)
    finding_severity: FindingSeverity = "High"
    finding_corrective_action: str | None = None
    finding_due_date: date | None = None


class ControlTestRead(BaseModel):
    """Persisted effectiveness test record."""

    id: str
    control_id: str
    control_title: str
    nist_csf_code: str
    evidence_id: str | None = None
    tested_by: UUID
    tested_by_name: str
    test_procedure: str
    sample_examined: str
    expected_result: str
    actual_result: str
    conclusion: Literal["Effective", "Ineffective"]
    tested_at: datetime


class FindingRead(BaseModel):
    """Audit finding & CAPA record."""

    id: str
    control_id: str
    control_title: str
    nist_csf_code: str
    control_test_id: str | None = None
    title: str
    severity: FindingSeverity
    raised_by: UUID
    raised_by_name: str
    raised_by_email: str
    owner_id: UUID
    owner_name: str
    corrective_action_plan: str
    recommendations: str | None = None
    due_date: date
    status: FindingStatus
    is_overdue: bool
    sla_due_at: datetime | None = None
    sla_remaining_seconds: int = 0
    sla_remaining_hours: int = 0
    sla_label: str = ""
    remediation_notes: str | None = None
    remediation_storage_key: str | None = None
    remediation_link: str | None = None
    verified_by: UUID | None = None
    verified_by_name: str | None = None
    reopen_reason: str | None = None
    closed_at: datetime | None = None
    created_at: datetime


class FindingCreateRequest(BaseModel):
    """Create a CAPA finding linked to a control and optional failed test."""

    control_id: str = Field(..., min_length=3, max_length=20)
    control_test_id: str | None = Field(default=None, max_length=20)
    title: str = Field(..., min_length=5, max_length=200)
    severity: FindingSeverity
    owner_id: UUID | None = None
    corrective_action_plan: str = Field(..., min_length=10)
    recommendations: str | None = None
    due_date: date


class FindingRemediateRequest(BaseModel):
    """Owner remediation submission for an open or reopened finding."""

    remediation_notes: str = Field(..., min_length=10)
    remediation_link: str | None = None
    remediation_filename: str | None = Field(default=None, max_length=255)
    attachment_content_base64: str | None = None
    attachment_mime_type: str | None = Field(default=None, max_length=120)


class FindingVerifyRequest(BaseModel):
    """Independent reviewer closure verification summarizing the verified solution."""

    verification_summary: str = Field(..., min_length=10, max_length=2000)


class FindingReopenRequest(BaseModel):
    """Schema requiring an explicit reason when reopening an inadequately remediated finding."""

    reopen_reason: str = Field(..., min_length=5, max_length=2000)


class NotificationEventRead(BaseModel):
    """Automated notification dispatch log entry."""

    id: UUID
    trigger_type: NotificationTriggerType
    recipients: list[str]
    subject: str
    summary: str
    related_entity_id: str
    created_at: datetime


class AuditLogRead(BaseModel):
    """Read-only audit log entry."""

    id: UUID
    actor_id: UUID | None = None
    actor_name: str
    actor_role: str
    action: str
    target_type: str
    target_id: str
    summary: str
    created_at: datetime


class PinnedTaskCard(BaseModel):
    """Prominent Newest Assigned Task & Deadline card on the User Dashboard."""

    task_id: str
    task_type: Literal["EVIDENCE_REQUEST", "CAPA_FINDING"]
    control_id: str
    nist_csf_code: str
    title: str
    description: str
    owner_id: UUID
    owner_name: str
    due_date: date
    status: str
    days_until_due: int
    action_href: str


class DashboardKpis(BaseModel):
    """Aggregated compliance assurance KPIs computed directly from live records."""

    total_controls: int
    outstanding_requests: int
    expired_or_rejected_evidence: int
    controls_effective: int
    controls_ineffective: int
    controls_not_assessed: int
    open_findings: int
    overdue_capas: int


class DashboardFilterOptions(BaseModel):
    """Dynamic filter options derived from live dataset."""

    owners: list[UserSummary]
    assessment_periods: list[str]
    statuses: list[str]


class DashboardSummaryResponse(BaseModel):
    """Complete role-aware dashboard payload."""

    pinned_newest_task: PinnedTaskCard | None = None
    kpis: DashboardKpis
    filter_options: DashboardFilterOptions
    controls: list[ControlDetail]
    evidence_items: list[EvidenceItemRead]
    findings: list[FindingRead]
    recent_notifications: list[NotificationEventRead]
    recent_audit_logs: list[AuditLogRead]


class ControlUpdateRequest(BaseModel):
    """Admin/Super-Admin payload to edit control metadata without altering effectiveness."""

    title: str = Field(..., min_length=5, max_length=200)
    domain: ControlDomain
    objective: str = Field(..., min_length=10)
    owner_id: UUID
    review_frequency: str = Field(..., min_length=3, max_length=40)
    regulatory_reference: str = Field(..., min_length=3, max_length=200)
    nist_csf_code: str = Field(..., min_length=3, max_length=30)
    nist_mapping_explanation: str = Field(..., min_length=10)


class AdminUserInviteRequest(BaseModel):
    """Admin payload to invite or assign standard GRC roles (cannot elevate to ADMIN/SUPER_ADMIN)."""

    email: str = Field(..., min_length=5, max_length=255)
    full_name: str = Field(..., min_length=2, max_length=150)
    role: Literal["USER", "CONTROL_OWNER", "EVIDENCE_REVIEWER", "READ_ONLY_AUDITOR"]
    domain_specialty: str | None = Field(default=None, max_length=80)

    @field_validator("email")
    @classmethod
    def normalize_invite_email(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if "@" not in cleaned or "." not in cleaned.split("@")[-1]:
            raise ValueError("Provide a valid email address.")
        return cleaned


class SuperAdminRoleUpdateRequest(BaseModel):
    """Super-Admin payload to promote or demote any user role."""

    role: UserRole
    domain_specialty: str | None = Field(default=None, max_length=80)


class ActiveSessionRead(BaseModel):
    """Session inspection record for Super-Admin kill-switch monitoring."""

    session_id: UUID
    user_id: UUID
    user_email: str
    user_name: str
    user_role: UserRole
    auth_provider: AuthProvider
    created_at: datetime
    expires_at: datetime
    ttl_policy_hours: int
    remaining_seconds: int
    is_revoked: bool
    revoked_at: datetime | None = None
    lock_policy_minutes: int = 0
    lock_remaining_seconds: int = 0
    is_locked: bool = False
    is_restricted_recovery: bool = False
    recovery_step_up_verified: bool = True


class GovernanceStatusResponse(BaseModel):
    """Non-secret runtime posture of Turnstile, Passkey/WebAuthn, OTP & session policies."""

    turnstile_mode: Literal["live_cloudflare", "dev_sandbox", "disabled_missing_key"]
    email_otp_ttl_minutes: int
    email_otp_rate_limit: str
    email_otp_lockout_attempts: int
    passkey_webauthn_enabled: bool = True
    webauthn_rp_id: str = "localhost"
    standard_user_session_ttl_hours: int
    admin_session_ttl_hours: int
    standard_user_session_lock_minutes: int = 20
    admin_session_lock_minutes: int = 30
    cookie_flags: str
    active_sessions_count: int


class AttachmentDownloadResponse(BaseModel):
    """Authorized short-lived signed attachment retrieval response."""

    evidence_id: str
    version_number: int
    original_filename: str
    storage_key: str
    signed_download_url: str
    expires_in_seconds: int
    authorized_role: UserRole
    sha256_digest: str | None = None


class RecoveryCodeStatusResponse(BaseModel):
    """Non-secret recovery code posture for the authenticated user."""

    remaining_codes_count: int
    total_codes_count: int
    has_active_breakglass: bool = False
    breakglass_expires_at: datetime | None = None
    compromise_locked: bool = False
    compromise_lock_reason: str | None = None


class RecoveryCodesGeneratedResponse(BaseModel):
    """One-time plaintext display of newly minted single-use recovery codes."""

    recovery_codes: list[str]
    generated_at: datetime
    message: str


class RecoveryStepUpVerifyPayload(BaseModel):
    """Second-layer verification payload for lost-passkey OTP recovery sessions."""

    recovery_code: str = Field(..., min_length=6, max_length=64)
    turnstile_token: str | None = Field(default=None, max_length=4096)


class BreakglassRequestCreate(BaseModel):
    """Optional reason submitted by a locked-out user requesting dual-control break-glass approval."""

    reason: str | None = Field(default=None, max_length=240)


class BreakglassRequestRead(BaseModel):
    """Pending or resolved dual-control break-glass recovery request shown in Super-Admin Command Center."""

    id: UUID
    user_id: UUID
    user_email: str
    user_name: str
    user_role: UserRole
    reason: str | None = None
    client_ip: str | None = None
    device_label: str | None = None
    status: Literal["PENDING", "APPROVED", "REJECTED"]
    decided_by_email: str | None = None
    decision_note: str | None = None
    created_at: datetime
    decided_at: datetime | None = None


class BreakglassDecisionRequest(BaseModel):
    """Independent Super-Admin decision on a pending break-glass request."""

    decision: Literal["APPROVE", "REJECT"]
    send_email: bool = True
    decision_note: str | None = Field(default=None, max_length=300)


class BreakglassVoucherResponse(BaseModel):
    """Short-lived 15-minute single-use break-glass voucher issued by an independent Super-Admin."""

    target_user_id: UUID
    target_user_email: str
    target_user_name: str
    voucher_code: str
    expires_at: datetime
    approved_by_email: str
    emailed_to_user: bool = False
    message: str


class CompromiseLockedAccountRead(BaseModel):
    """Account locked under automatic compromise protection awaiting independent Super-Admin unlock."""

    user_id: UUID
    email: str
    full_name: str
    role: UserRole
    compromise_locked_at: datetime | None = None
    compromise_lock_reason: str | None = None


class CompromiseMonitoringOverviewResponse(BaseModel):
    """Super-Admin live compromise monitoring board for restricted recovery sessions, break-glass queue & locked accounts."""

    monitored_recovery_sessions: list[ActiveSessionRead]
    locked_accounts: list[CompromiseLockedAccountRead]
    pending_breakglass_requests: list[BreakglassRequestRead] = Field(default_factory=list)


class CompromiseUnlockResponse(BaseModel):
    """Result of an independent Super-Admin unlocking a compromise-locked account."""

    user_id: UUID
    email: str
    full_name: str
    unlocked_by_email: str
    unlocked_at: datetime
    message: str


class MessageRecipientGroup(BaseModel):
    """Named team group recipient for instant compliance/complaints broadcast."""

    id: str = Field(..., min_length=3, max_length=64)
    name: str
    description: str
    badge: str
    member_count: int = Field(ge=0)
    member_names: list[str] = Field(default_factory=list)


class InternalMessageCreate(BaseModel):
    """Compose payload for authenticated internal platform mail/messaging."""

    recipient_id: UUID | None = None
    recipient_group: str | None = Field(default=None, min_length=3, max_length=64)
    recipient_query: str | None = Field(default=None, min_length=2, max_length=255)
    subject: str = Field(..., min_length=3, max_length=160)
    body: str = Field(..., min_length=2, max_length=4000)


class InternalMessageRead(BaseModel):
    """Serialized internal message entry."""

    id: UUID
    sender_id: UUID
    sender_name: str
    sender_email: str
    sender_role: UserRole
    recipient_id: UUID
    recipient_name: str
    recipient_email: str
    recipient_role: UserRole
    subject: str
    body: str
    is_read: bool
    read_at: datetime | None = None
    created_at: datetime
    relayed_from_alias: str | None = None
    delivered_to_group: str | None = None
    delivered_count: int = 1


class MessagesOverviewResponse(BaseModel):
    """Inbox, sent messages, unread count, and role-scoped allowed recipients."""

    inbox: list[InternalMessageRead]
    sent: list[InternalMessageRead]
    unread_count: int
    allowed_recipients: list[UserSummary]
    recipient_groups: list[MessageRecipientGroup] = Field(default_factory=list)


class ContactAliasCreate(BaseModel):
    """Link a fictitious or secondary email alias (e.g. @paybridge.ng) to a real primary user."""

    primary_user_id: UUID
    alias_email: str = Field(..., min_length=5, max_length=255)
    alias_label: str | None = Field(default=None, max_length=120)


class ContactAliasRead(BaseModel):
    """Persisted contact alias link."""

    id: UUID
    primary_user_id: UUID
    primary_user_name: str
    primary_user_email: str
    alias_email: str
    alias_label: str | None = None
    created_at: datetime


class SuggestedAliasMatch(BaseModel):
    """Auto-detected name match between a @paybridge.ng persona and a real user account."""

    alias_email: str
    persona_name: str
    primary_user_id: UUID
    primary_user_name: str
    primary_user_email: str


class ContactAliasOverviewResponse(BaseModel):
    """All configured contact aliases plus auto-detected name-matched suggestions."""

    aliases: list[ContactAliasRead]
    suggested_matches: list[SuggestedAliasMatch]


AdminRoomMessageType = Literal["CHAT", "TASK_NOTE", "HANDOFF"]


class AdminRoomMessageCreate(BaseModel):
    """Post a chat message or pinned operational note in the Admin Command Room."""

    content: str = Field(..., min_length=2, max_length=2000)
    message_type: AdminRoomMessageType = "CHAT"
    related_case_id: str | None = Field(default=None, max_length=40)
    is_pinned: bool = False


class AdminRoomMessageRead(BaseModel):
    """Serialized Admin Command Room message."""

    id: UUID
    author_id: UUID
    author_name: str
    author_email: str
    author_role: UserRole
    message_type: AdminRoomMessageType
    content: str
    related_case_id: str | None = None
    is_pinned: bool
    created_at: datetime


class MemberWorkProgressRead(BaseModel):
    """Automated per-person GRC work progress metrics computed live from database state."""

    user_id: UUID
    full_name: str
    email: str
    role: UserRole
    domain_specialty: str | None = None
    total_assigned: int
    completed_count: int
    in_progress_count: int
    overdue_count: int
    open_findings_count: int
    completion_pct: int
    presence_status: Literal["online", "away", "offline"] = "offline"
    latest_task_title: str | None = None


class AdminRoomOverviewResponse(BaseModel):
    """Combined Admin Command Room state: pinned notes, live chat, and automated progress tracker."""

    pinned_notes: list[AdminRoomMessageRead]
    messages: list[AdminRoomMessageRead]
    work_progress_tracker: list[MemberWorkProgressRead]
    generated_at: datetime


DsarRequestType = Literal["DATA_EXPORT", "DELETE_PERSONAL_DATA", "DELETE_ACCOUNT"]
DsarStatus = Literal[
    "PENDING_APPROVAL",
    "APPROVED_RELEASED",
    "DOWNLOADED",
    "REJECTED",
    "EXPIRED",
    "COMPLETED",
]


class PrivacyConsentSignRequest(BaseModel):
    """Digital signature submission for the RemediateHQ Data Use & Privacy Agreement."""

    signed_name: str = Field(..., min_length=2, max_length=150)
    accepted_data_processing: bool
    accepted_confidentiality: bool
    accepted_data_rights: bool


class PrivacyConsentReceiptRead(BaseModel):
    """Immutable signed consent receipt."""

    id: UUID
    user_id: UUID
    agreement_version: str
    signed_name: str
    accepted_data_processing: bool
    accepted_confidentiality: bool
    accepted_data_rights: bool
    signed_at: datetime


class DsarExportRequestCreate(BaseModel):
    """User-verified Data Export (DSAR) request."""

    verification_method: Literal["PASSKEY_SESSION", "EMAIL_OTP"] = "PASSKEY_SESSION"
    otp_code: str | None = Field(default=None, min_length=6, max_length=6)


class DsarDecisionRequest(BaseModel):
    """Super-Admin or DPO decision to approve/release or reject a DSAR export request."""

    decision: Literal["APPROVE_RELEASE", "REJECT"]
    reason: str | None = Field(default=None, max_length=500)


class DsarRequestRead(BaseModel):
    """Serialized DSAR request with 7-day release window and daily reminder tracking."""

    id: UUID
    user_id: UUID
    user_name: str
    user_email: str
    user_role: UserRole
    request_type: DsarRequestType
    status: DsarStatus
    verified_method: str
    requested_at: datetime
    approved_by_id: UUID | None = None
    approved_by_name: str | None = None
    approved_at: datetime | None = None
    rejection_reason: str | None = None
    release_expires_at: datetime | None = None
    days_remaining: int | None = None
    downloaded_at: datetime | None = None
    reminder_count: int = 0
    last_reminder_at: datetime | None = None


class UserPrivacyOverviewResponse(BaseModel):
    """User's own privacy agreement status, receipts, and DSAR export history."""

    current_agreement_version: str
    requires_consent: bool
    latest_consent: PrivacyConsentReceiptRead | None = None
    dsar_requests: list[DsarRequestRead]


class AdminDsarQueueResponse(BaseModel):
    """DSAR queue view: read-only for ADMINs, actionable (Approve & Release / Reject) for SUPER_ADMIN & DPO."""

    can_approve: bool
    requests: list[DsarRequestRead]
    dpo_users: list[UserSummary]


class DeletePersonalDataRequest(BaseModel):
    """Verified erasure of caller's personal messages and optional profile metadata."""

    confirmation_phrase: str = Field(..., min_length=6, max_length=64)
    otp_code: str | None = Field(default=None, min_length=6, max_length=6)


class DeleteAccountRequest(BaseModel):
    """Verified permanent account deletion with cryptographic pseudonymization preserving GRC audit logs."""

    confirmation_phrase: str = Field(..., min_length=6, max_length=64)
    otp_code: str | None = Field(default=None, min_length=6, max_length=6)


class DpoAssignmentRequest(BaseModel):
    """Super-Admin toggle to designate or remove a user as Data Protection Officer (DPO)."""

    is_dpo: bool


RoleUpgradeStatus = Literal["PENDING", "APPROVED", "DECLINED"]


class RoleUpgradeRequestCreate(BaseModel):
    """Self-service request to upgrade account role."""

    requested_role: Literal[
        "CONTROL_OWNER", "EVIDENCE_REVIEWER", "READ_ONLY_AUDITOR", "ADMIN", "SUPER_ADMIN"
    ]
    justification: str = Field(..., min_length=8, max_length=600)


class RoleUpgradeDecisionRequest(BaseModel):
    """Admin or Super-Admin approval/decline decision for a role upgrade request."""

    decision: Literal["APPROVE", "DECLINE"]
    decision_note: str | None = Field(default=None, max_length=500)


class RoleUpgradeRequestRead(BaseModel):
    """Serialized role upgrade request entry."""

    id: UUID
    user_id: UUID
    user_name: str
    user_email: str
    current_role: UserRole
    requested_role: UserRole
    justification: str
    status: RoleUpgradeStatus
    decided_by_id: UUID | None = None
    decided_by_name: str | None = None
    decision_note: str | None = None
    created_at: datetime
    decided_at: datetime | None = None
    can_decide: bool = False


class ReportEmailRequest(BaseModel):
    """Request to email a live-filtered CSV or PDF compliance report as an attachment."""

    type: Literal["evidence_index", "assurance_report"] = "assurance_report"
    format: Literal["csv", "pdf"] = "pdf"
    owner_id: UUID | None = None
    assessment_period: str | None = Field(default=None, max_length=64)
    status: str | None = Field(default=None, max_length=40)
    recipient_email: str | None = Field(default=None, max_length=255)
    note: str | None = Field(default=None, max_length=240)


class ReportEmailResponse(BaseModel):
    """Confirmation of emailed compliance report attachment."""

    filename: str
    format: Literal["csv", "pdf"]
    recipient_email: str
    delivery_status: str
    message: str
