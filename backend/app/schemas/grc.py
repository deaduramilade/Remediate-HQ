"""Pydantic v2 domain and authentication schemas enforcing RemediateHQ invariants."""

from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

UserRole = Literal[
    "CONTROL_OWNER",
    "EVIDENCE_REVIEWER",
    "READ_ONLY_AUDITOR",
    "ADMIN",
    "SUPER_ADMIN",
]

AuthProvider = Literal["EMAIL_OTP", "GOOGLE", "MICROSOFT"]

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


class UserSummary(BaseModel):
    """Directory entry for PayBridge NG owners, reviewers, and admins."""

    id: UUID
    email: str
    full_name: str
    role: UserRole
    domain_specialty: str | None = None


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


class ResumeSessionPayload(BaseModel):
    """Cloudflare Turnstile token required to resume a locked session."""

    turnstile_token: str = Field(..., min_length=1, max_length=4096)


class OAuthInitResponse(BaseModel):
    """Authorization Code + PKCE redirect details for Google / Microsoft SSO."""

    provider: Literal["google", "microsoft"]
    authorization_url: str
    state: str
    code_challenge_method: Literal["S256"] = "S256"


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

    control_id: str = Field(..., min_length=3, max_length=20)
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
    role: Literal["CONTROL_OWNER", "EVIDENCE_REVIEWER", "READ_ONLY_AUDITOR"]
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


class GovernanceStatusResponse(BaseModel):
    """Non-secret runtime posture of Turnstile, OAuth, OTP & session policies."""

    turnstile_mode: Literal["live_cloudflare", "dev_sandbox", "disabled_missing_key"]
    email_otp_ttl_minutes: int
    email_otp_rate_limit: str
    email_otp_lockout_attempts: int
    google_oauth_configured: bool
    microsoft_oauth_configured: bool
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
