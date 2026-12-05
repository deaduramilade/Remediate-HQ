"""SQLAlchemy 2.0 ORM definitions matching backend/app/db/schema.sql."""

from datetime import date, datetime
from uuid import UUID, uuid4

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, String, Text, Uuid as PG_UUID, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.session import Base


class User(Base):
    """Platform user account with explicit GRC role and domain specialty."""

    __tablename__ = "users"

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    full_name: Mapped[str] = mapped_column(String(150), nullable=False)
    role: Mapped[str] = mapped_column(String(40), nullable=False)
    domain_specialty: Mapped[str | None] = mapped_column(String(80))
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    sound_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    email_login_alerts: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    email_task_alerts: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    admin_presence_banners: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    requires_passkey_enrollment: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    compromise_locked: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    compromise_locked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    compromise_lock_reason: Mapped[str | None] = mapped_column(String(255))
    recovery_breakglass_code_hash: Mapped[str | None] = mapped_column(String(255))
    recovery_breakglass_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    recovery_breakglass_approved_by: Mapped[UUID | None] = mapped_column(PG_UUID(as_uuid=True))
    is_dpo: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_deleted: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    privacy_consent_version: Mapped[str | None] = mapped_column(String(32))
    privacy_consent_signed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class UserSession(Base):
    """Server-side persistent session enforcing 24h User vs 12h Admin strict TTLs."""

    __tablename__ = "user_sessions"

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    token_hash: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    auth_provider: Mapped[str] = mapped_column(String(30), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Last successful Cloudflare Turnstile check (sign-in or resume). NULL => created_at.
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    current_route: Mapped[str | None] = mapped_column(String(120))
    current_activity: Mapped[str | None] = mapped_column(String(160))
    worked_seconds: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    client_ip: Mapped[str | None] = mapped_column(String(64))
    user_agent: Mapped[str | None] = mapped_column(String(255))
    is_restricted_recovery: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    recovery_step_up_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    recovery_failed_attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


class OtpToken(Base):
    """Hashed 6-digit passwordless Email OTP token with 10-minute expiry."""

    __tablename__ = "otp_tokens"

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    email: Mapped[str] = mapped_column(String(255), nullable=False)
    code_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class UserPasskey(Base):
    """FIDO2 / WebAuthn public-key credential bound to a user account."""

    __tablename__ = "user_passkeys"

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    credential_id: Mapped[str] = mapped_column(String(512), unique=True, nullable=False)
    public_key_cose: Mapped[str] = mapped_column(Text, nullable=False)
    sign_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    device_name: Mapped[str] = mapped_column(String(120), nullable=False, default="Security Passkey")
    transports: Mapped[str | None] = mapped_column(String(160))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class UserRecoveryCode(Base):
    """Hashed single-use high-entropy cryptographic recovery code for lost-passkey step-up."""

    __tablename__ = "user_recovery_codes"

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    code_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class InternalMessage(Base):
    """Authenticated internal platform mail/message with anti-spam rate limiting."""

    __tablename__ = "internal_messages"

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    sender_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    recipient_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    subject: Mapped[str] = mapped_column(String(160), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    is_read: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class Control(Base):
    """Security control mapped to NIST CSF 2.0 with decoupled evidence & effectiveness states."""

    __tablename__ = "controls"

    id: Mapped[str] = mapped_column(String(20), primary_key=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    domain: Mapped[str] = mapped_column(String(80), nullable=False)
    objective: Mapped[str] = mapped_column(Text, nullable=False)
    owner_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id"), nullable=False
    )
    review_frequency: Mapped[str] = mapped_column(String(40), nullable=False)
    regulatory_reference: Mapped[str] = mapped_column(String(200), nullable=False)
    nist_csf_code: Mapped[str] = mapped_column(String(30), nullable=False)
    nist_mapping_explanation: Mapped[str] = mapped_column(Text, nullable=False)
    evidence_status: Mapped[str] = mapped_column(String(30), nullable=False, default="Requested")
    effectiveness_status: Mapped[str] = mapped_column(
        String(30), nullable=False, default="Not Assessed"
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class EvidenceItem(Base):
    """Evidence request and lifecycle tracking item linked to a security control."""

    __tablename__ = "evidence_items"

    id: Mapped[str] = mapped_column(String(20), primary_key=True)
    control_id: Mapped[str] = mapped_column(
        String(20), ForeignKey("controls.id"), nullable=False
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    assessment_period: Mapped[str] = mapped_column(String(30), nullable=False)
    requested_by: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id"), nullable=False
    )
    owner_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id"), nullable=False
    )
    due_date: Mapped[date] = mapped_column(Date, nullable=False)
    expiry_date: Mapped[date | None] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(30), nullable=False, default="Requested")
    current_version: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class EvidenceVersion(Base):
    """Immutable append-only submission version preserving prior rejections and files."""

    __tablename__ = "evidence_versions"

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    evidence_id: Mapped[str] = mapped_column(
        String(20), ForeignKey("evidence_items.id"), nullable=False
    )
    version_number: Mapped[int] = mapped_column(Integer, nullable=False)
    submission_type: Mapped[str] = mapped_column(String(30), nullable=False)
    entry_notes: Mapped[str | None] = mapped_column(Text)
    external_link: Mapped[str | None] = mapped_column(Text)
    storage_key: Mapped[str | None] = mapped_column(String(255))
    original_filename: Mapped[str | None] = mapped_column(String(255))
    submitted_by: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id"), nullable=False
    )
    submitted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    review_decision: Mapped[str | None] = mapped_column(String(20))
    reviewer_id: Mapped[UUID | None] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("users.id"))
    reviewer_comment: Mapped[str | None] = mapped_column(Text)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ControlTest(Base):
    """Independent control operating effectiveness test result."""

    __tablename__ = "control_tests"

    id: Mapped[str] = mapped_column(String(20), primary_key=True)
    control_id: Mapped[str] = mapped_column(
        String(20), ForeignKey("controls.id"), nullable=False
    )
    evidence_id: Mapped[str | None] = mapped_column(
        String(20), ForeignKey("evidence_items.id")
    )
    tested_by: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id"), nullable=False
    )
    test_procedure: Mapped[str] = mapped_column(Text, nullable=False)
    sample_examined: Mapped[str] = mapped_column(Text, nullable=False)
    expected_result: Mapped[str] = mapped_column(Text, nullable=False)
    actual_result: Mapped[str] = mapped_column(Text, nullable=False)
    conclusion: Mapped[str] = mapped_column(String(20), nullable=False)
    tested_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class Finding(Base):
    """Audit finding and CAPA tracking record with reopen & closure verification."""

    __tablename__ = "findings"

    id: Mapped[str] = mapped_column(String(20), primary_key=True)
    control_id: Mapped[str] = mapped_column(
        String(20), ForeignKey("controls.id"), nullable=False
    )
    control_test_id: Mapped[str | None] = mapped_column(
        String(20), ForeignKey("control_tests.id")
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    severity: Mapped[str] = mapped_column(String(20), nullable=False)
    raised_by: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id"), nullable=False
    )
    owner_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id"), nullable=False
    )
    corrective_action_plan: Mapped[str] = mapped_column(Text, nullable=False)
    recommendations: Mapped[str | None] = mapped_column(Text)
    due_date: Mapped[date] = mapped_column(Date, nullable=False)
    status: Mapped[str] = mapped_column(String(30), nullable=False, default="Open")
    remediation_notes: Mapped[str | None] = mapped_column(Text)
    remediation_storage_key: Mapped[str | None] = mapped_column(String(255))
    remediation_link: Mapped[str | None] = mapped_column(Text)
    verified_by: Mapped[UUID | None] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("users.id"))
    reopen_reason: Mapped[str | None] = mapped_column(Text)
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class AuditLog(Base):
    """Append-only immutable audit log entry."""

    __tablename__ = "audit_logs"

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    actor_id: Mapped[UUID | None] = mapped_column(PG_UUID(as_uuid=True), ForeignKey("users.id"))
    actor_role: Mapped[str] = mapped_column(String(40), nullable=False)
    action: Mapped[str] = mapped_column(String(60), nullable=False)
    target_type: Mapped[str] = mapped_column(String(40), nullable=False)
    target_id: Mapped[str] = mapped_column(String(40), nullable=False)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class UserContactAlias(Base):
    """Links fictitious or secondary emails (e.g. @paybridge.ng) to a real user's primary account."""

    __tablename__ = "user_contact_aliases"

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    primary_user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    alias_email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    alias_label: Mapped[str | None] = mapped_column(String(120))
    linked_by_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class AdminRoomMessage(Base):
    """Admin & Super-Admin internal command chatroom and pinned operational notes."""

    __tablename__ = "admin_room_messages"

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    author_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    message_type: Mapped[str] = mapped_column(String(24), nullable=False, default="CHAT")
    content: Mapped[str] = mapped_column(Text, nullable=False)
    related_case_id: Mapped[str | None] = mapped_column(String(40))
    is_pinned: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    pinned_by_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class UserPrivacyConsent(Base):
    """Immutable digital signature record for the RemediateHQ Data Use & Privacy Agreement."""

    __tablename__ = "user_privacy_consents"

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    agreement_version: Mapped[str] = mapped_column(String(32), nullable=False)
    signed_name: Mapped[str] = mapped_column(String(150), nullable=False)
    accepted_data_processing: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    accepted_confidentiality: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    accepted_data_rights: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    ip_hash: Mapped[str | None] = mapped_column(String(128))
    user_agent: Mapped[str | None] = mapped_column(String(255))
    signed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class DsarRequest(Base):
    """Verified Data Subject Access & Erasure Request with 7-day release window and daily reminders."""

    __tablename__ = "dsar_requests"

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    request_type: Mapped[str] = mapped_column(String(32), nullable=False, default="DATA_EXPORT")
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="PENDING_APPROVAL")
    verified_method: Mapped[str] = mapped_column(String(32), nullable=False, default="PASSKEY_SESSION")
    requested_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    approved_by_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL")
    )
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    rejection_reason: Mapped[str | None] = mapped_column(Text)
    release_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    downloaded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    reminder_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    last_reminder_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class RoleUpgradeRequest(Base):
    """Self-service role upgrade request reviewed by Admins (standard roles) or Super-Admins (privileged roles)."""

    __tablename__ = "role_upgrade_requests"

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    current_role: Mapped[str] = mapped_column(String(40), nullable=False)
    requested_role: Mapped[str] = mapped_column(String(40), nullable=False)
    justification: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="PENDING")
    decided_by_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL")
    )
    decision_note: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class BreakGlassRequest(Base):
    """Pending dual-control break-glass recovery voucher request queued for independent Super-Admin review."""

    __tablename__ = "break_glass_requests"

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_email: Mapped[str] = mapped_column(String(255), nullable=False)
    user_name: Mapped[str] = mapped_column(String(140), nullable=False)
    user_role: Mapped[str] = mapped_column(String(40), nullable=False)
    reason: Mapped[str | None] = mapped_column(Text)
    client_ip: Mapped[str | None] = mapped_column(String(64))
    device_label: Mapped[str | None] = mapped_column(String(120))
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="PENDING")
    decided_by_id: Mapped[UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL")
    )
    decided_by_email: Mapped[str | None] = mapped_column(String(255))
    decision_note: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
