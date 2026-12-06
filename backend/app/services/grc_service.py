"""PayBridge NG seed dataset, auto-assignment engine, SoD-guarded GRC workflows, and notifications."""

from __future__ import annotations

import csv
import io
import logging
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from threading import Lock
from typing import Literal
from uuid import UUID, uuid4

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import (
    PRIVILEGED_ROLES,
    enforce_segregation_of_duties,
    validate_https_evidence_url,
)
from app.db.session import (
    Base,
    get_engine,
    get_session_factory,
    has_configured_database_url,
)
from app.models.grc import (
    AuditLog,
    Control,
    ControlTest,
    EvidenceItem,
    EvidenceVersion,
    Finding,
    User,
)
from app.schemas.grc import (
    AdminCalendarEventRead,
    AdminCalendarResponse,
    AttachmentDownloadResponse,
    AuditLogRead,
    AuthenticatedUserRead,
    ControlCreate,
    ControlDetail,
    ControlDomain,
    ControlTestExecuteRequest,
    ControlTestRead,
    ControlUpdateRequest,
    DashboardFilterOptions,
    DashboardKpis,
    DashboardSummaryResponse,
    EffectivenessStatus,
    EvidenceItemRead,
    EvidenceReviewDecisionRequest,
    EvidenceStatus,
    EvidenceSubmissionCreate,
    EvidenceVersionRead,
    FindingCreateRequest,
    FindingRead,
    FindingRemediateRequest,
    FindingReopenRequest,
    FindingSeverity,
    FindingStatus,
    FindingVerifyRequest,
    MultiModalIntakeRequest,
    NotificationEventRead,
    NotificationTriggerType,
    OwnerOverrideRequest,
    PinnedTaskCard,
    ReportEmailRequest,
    ReportEmailResponse,
    SessionInfoResponse,
    SubmissionType,
    UserSummary,
)
from app.services.session_service import (
    WAT_TZ,
    _memory_store,
    get_admin_work_time,
    list_directory_users,
    send_transactional_email,
)
from app.services.message_service import dispatch_system_case_notification
from app.services.storage_service import (
    build_signed_download_url,
    get_stored_attachment_digest,
    read_private_attachment,
    store_private_attachment,
)

logger = logging.getLogger(__name__)


@dataclass
class _ControlRecord:
    id: str
    title: str
    domain: ControlDomain
    objective: str
    owner_id: UUID
    review_frequency: str
    regulatory_reference: str
    nist_csf_code: str
    nist_mapping_explanation: str
    evidence_status: EvidenceStatus
    effectiveness_status: EffectivenessStatus
    created_at: datetime


@dataclass
class _EvidenceVersionRecord:
    id: UUID
    evidence_id: str
    version_number: int
    submission_type: SubmissionType
    entry_notes: str | None
    external_link: str | None
    storage_key: str | None
    original_filename: str | None
    submitted_by: UUID
    submitted_at: datetime
    review_decision: Literal["Accepted", "Rejected"] | None = None
    reviewer_id: UUID | None = None
    reviewer_comment: str | None = None
    reviewed_at: datetime | None = None


@dataclass
class _EvidenceItemRecord:
    id: str
    control_id: str
    title: str
    description: str
    assessment_period: str
    requested_by: UUID
    owner_id: UUID
    due_date: date
    expiry_date: date | None
    status: EvidenceStatus
    current_version: int
    created_at: datetime
    versions: list[_EvidenceVersionRecord] = field(default_factory=list)


@dataclass
class _ControlTestRecord:
    id: str
    control_id: str
    evidence_id: str | None
    tested_by: UUID
    test_procedure: str
    sample_examined: str
    expected_result: str
    actual_result: str
    conclusion: Literal["Effective", "Ineffective"]
    tested_at: datetime


@dataclass
class _FindingRecord:
    id: str
    control_id: str
    control_test_id: str | None
    title: str
    severity: FindingSeverity
    raised_by: UUID
    owner_id: UUID
    corrective_action_plan: str
    recommendations: str | None
    due_date: date
    status: FindingStatus
    created_at: datetime
    remediation_notes: str | None = None
    remediation_storage_key: str | None = None
    remediation_link: str | None = None
    verified_by: UUID | None = None
    reopen_reason: str | None = None
    closed_at: datetime | None = None


@dataclass
class _NotificationRecord:
    id: UUID
    trigger_type: NotificationTriggerType
    recipients: list[str]
    subject: str
    summary: str
    related_entity_id: str
    created_at: datetime


@dataclass
class _AuditRecord:
    id: UUID
    actor_id: UUID | None
    actor_name: str
    actor_role: str
    action: str
    target_type: str
    target_id: str
    summary: str
    created_at: datetime


def _today_wat() -> date:
    return datetime.now(WAT_TZ).date()


def compute_capa_sla_snapshot(
    due_date: date,
    status: str,
    *,
    now: datetime | None = None,
) -> tuple[datetime, int, int, bool, str]:
    """Compute exact WAT (UTC+1) end-of-day CAPA SLA countdown without UTC/12h shifts."""
    sla_due_at = datetime(due_date.year, due_date.month, due_date.day, 23, 59, 59, tzinfo=WAT_TZ)
    if status == "Closed":
        return sla_due_at, 0, 0, False, "Closed"

    if now is None:
        now_utc = datetime.now(timezone.utc)
    elif now.tzinfo is None:
        now_utc = now.replace(tzinfo=timezone.utc)
    else:
        now_utc = now.astimezone(timezone.utc)

    delta_seconds = int((sla_due_at.astimezone(timezone.utc) - now_utc).total_seconds())
    if delta_seconds < 0:
        overdue_sec = abs(delta_seconds)
        if overdue_sec >= 86400:
            label = f"Overdue · {overdue_sec // 86400}d past"
        else:
            label = f"Overdue · {max(1, overdue_sec // 3600)}h past"
        return sla_due_at, 0, 0, True, label

    remaining_seconds = delta_seconds
    remaining_hours = delta_seconds // 3600
    if delta_seconds < 3600:
        label = f"{max(1, delta_seconds // 60)}m left"
    elif delta_seconds < 48 * 3600:
        hrs = delta_seconds // 3600
        mins = (delta_seconds % 3600) // 60
        label = f"{hrs}h {mins}m left" if mins > 0 else f"{hrs}h left"
    else:
        days = delta_seconds // 86400
        rem_h = (delta_seconds % 86400) // 3600
        label = f"{days}d {rem_h}h left" if rem_h > 0 else f"{days}d left"
    return sla_due_at, remaining_seconds, remaining_hours, False, label


class _GrcStore:
    """Thread-safe GRC repository seeded with PayBridge NG fictitious dataset."""

    def __init__(self) -> None:
        self.lock = Lock()
        self.controls: dict[str, _ControlRecord] = {}
        self.evidence: dict[str, _EvidenceItemRecord] = {}
        self.tests: dict[str, _ControlTestRecord] = {}
        self.findings: dict[str, _FindingRecord] = {}
        self.notifications: list[_NotificationRecord] = []
        self.audit_logs: list[_AuditRecord] = []
        self._seeded: bool = False

    def ensure_seeded_locked(self) -> None:
        """Lazily populate the in-memory PayBridge NG baseline without touching the DB at import time."""
        if not self._seeded and not self.controls:
            self._seed_paybridge_dataset_locked()

    def reset(self) -> None:
        with self.lock:
            self.controls.clear()
            self.evidence.clear()
            self.tests.clear()
            self.findings.clear()
            self.notifications.clear()
            self.audit_logs.clear()
            self._seeded = False
            self._seed_paybridge_dataset_locked()

    def _user_map_locked(self) -> dict[str, UserSummary]:
        # Resolve deterministic PayBridge NG seed accounts directly from _memory_store
        # so in-memory baseline construction never opens a DB connection at import/startup time.
        with _memory_store.lock:
            return {
                email: UserSummary(
                    id=u.id,
                    email=u.email,
                    full_name=u.full_name,
                    role=u.role,  # type: ignore[arg-type]
                    domain_specialty=u.domain_specialty,
                )
                for email, u in _memory_store.users_by_email.items()
            }

    def _seed_paybridge_dataset_locked(self) -> None:
        users = self._user_map_locked()
        adaeze = users["adaeze.okafor@paybridge.ng"].id
        funke = users["funke.adeyemi@paybridge.ng"].id
        chinedu = users["chinedu.obi@paybridge.ng"].id
        musa = users["musa.danjuma@paybridge.ng"].id
        ngozi = users["ngozi.eze@paybridge.ng"].id
        tunde = users["tunde.bakare@paybridge.ng"].id
        dolapo = users["dolapo.johnson@paybridge.ng"].id
        samuel = users["samuel.okunribido@paybridge.ng"].id

        base_ts = datetime(2026, 11, 1, 9, 0, tzinfo=timezone.utc)
        today = _today_wat()

        controls_seed: list[tuple[str, str, ControlDomain, str, UUID, str, str, str, str, EvidenceStatus, EffectivenessStatus]] = [
            ("CTL-01", "Enforce Phishing-Resistant MFA for Core Banking & Admin Portals", "Access Management", "Require hardware/TOTP MFA across NIBSS settlement consoles, cloud IAM, and administrative portals.", adaeze, "Quarterly", "CBN Cybersecurity Guidelines §4.2", "PR.AA-01", "Identities and credentials for PayBridge NG staff are verified using MFA before access.", "Accepted", "Effective"),
            ("CTL-02", "Privileged Payment Switch Access Review", "Access Management", "Quarterly recertification of super-user privileges on the PayBridge NG payment switch and settlement ledger.", adaeze, "Quarterly", "CBN Risk-Based Cybersecurity §4.4", "PR.AA-05", "Enforces least privilege and periodic access recertification for payment rail operators.", "Accepted", "Not Assessed"),
            ("CTL-03", "Automated Offboarding & Token Revocation Within 2 Hours", "Access Management", "Revoke SSO, VPN, and API tokens within 2 hours of HR termination or role transfer.", adaeze, "Monthly", "ISO 27001 A.5.18 / NDPA", "PR.AA-03", "Ensures terminated personnel lose immediate access to fintech infrastructure.", "Under Review", "Not Assessed"),
            ("CTL-04", "Production Endpoint & Card-Data Asset Inventory", "Asset Management", "Maintain an automated CMDB inventory of all Lagos & Abuja cloud instances, HSMs, and POS gateways.", funke, "Monthly", "CBN Cybersecurity §3.1", "ID.AM-01", "Inventories hardware and cloud workloads processing Nigerian payment traffic.", "Accepted", "Effective"),
            ("CTL-05", "Cryptographic Key & HSM Asset Lifecycle Management", "Asset Management", "Rotate HSM master keys annually and inventory TLS certificates before expiration.", funke, "Quarterly", "PCI-DSS v4.0 Req 3.6", "PR.DS-01", "Protects data-at-rest and cryptographic assets via strict HSM key rotation.", "Requested", "Not Assessed"),
            ("CTL-06", "Immutable Settlement Database Backups & RTO Drill", "Backups", "Execute daily encrypted snapshots of PostgreSQL ledger databases with quarterly offline restoration drills.", chinedu, "Quarterly", "CBN Business Continuity §5.3", "PR.DS-11", "Verifies data-at-rest resilience and recovery time objectives for settlement ledgers.", "Submitted", "Ineffective"),
            ("CTL-07", "Cross-Region Backup Replication & Integrity Checksums", "Backups", "Replicate encrypted backups across isolated regions and validate SHA-256 restore integrity weekly.", chinedu, "Monthly", "NDPA 2023 Art. 39", "PR.IR-04", "Provides verifiable backup integrity across geographically separated Nigerian cloud zones.", "Accepted", "Effective"),
            ("CTL-08", "24/7 SIEM Fraud & Payment Anomaly Alert Triage", "Incident Handling", "Monitor NIBSS NIP gateway anomalies, failed MFA bursts, and API abuse with 15-minute triage SLA.", musa, "Monthly", "CBN Cybersecurity §6.1", "DE.CM-01", "Continuous security monitoring detects anomalous transaction or identity patterns.", "Accepted", "Effective"),
            ("CTL-09", "CBN 24-Hour Cyber Incident Reporting Playbook & Drill", "Incident Handling", "Conduct semi-annual tabletop drills verifying regulatory notification to CBN & ngCERT within 24 hours.", musa, "Semi-Annual", "CBN Incident Directive §6.4", "RS.CO-02", "Ensures timely external reporting of high-severity payment platform incidents.", "Expired", "Ineffective"),
            ("CTL-10", "Automated Ransomware Containment & Forensic Snapshot Runbook", "Incident Handling", "Isolate compromised workloads and preserve volatile forensic memory images within 30 minutes.", musa, "Quarterly", "NIST CSF 2.0 / CBN §6.2", "RS.MI-01", "Limits operational blast radius during active security containment events.", "Accepted", "Effective"),
            ("CTL-11", "Third-Party Payment Aggregator Security Assessment", "Governance", "Perform annual security and NDPA due diligence on NIBSS, Telco USSD, and KYC vendor integrations.", ngozi, "Annual", "NDPA 2023 / CBN §7.1", "GV.SC-06", "Evaluates cybersecurity and privacy posture of fintech third-party service providers.", "Accepted", "Effective"),
            ("CTL-12", "NDPA Data Protection Impact Assessment (DPIA) Governance", "Governance", "Complete DPIA reviews before launching new BVN/NIN onboarding or wallet features.", ngozi, "Semi-Annual", "NDPA 2023 §28", "GV.RM-02", "Establishes formal privacy risk tolerance and approval prior to customer data processing.", "Submitted", "Not Assessed"),
            ("CTL-13", "Production Change Management & Dual-Approval Gate", "Governance", "Require peer code review, CI security scan, and CAB sign-off prior to production payment deployment.", ngozi, "Monthly", "CBN IT Governance §4.8", "PR.PS-02", "Prevents unauthorized or untested code changes in settlement microservices.", "Accepted", "Effective"),
            ("CTL-14", "API Gateway Rate Limiting & WAF Rule Enforcement", "Access Management", "Enforce Cloudflare WAF OWASP rules and mTLS/rate limits on external merchant payout APIs.", adaeze, "Monthly", "CBN Open Banking API Standard", "PR.IR-01", "Protects public-facing fintech APIs against credential stuffing and volumetric abuse.", "Accepted", "Effective"),
            ("CTL-15", "Vulnerability Management & Critical Patch SLA (7 Days)", "Asset Management", "Scan container images and hosts weekly; remediate Critical CVEs within 7 days.", funke, "Monthly", "CBN Cybersecurity §5.1", "ID.RA-01", "Identifies and tracks timely remediation of software vulnerabilities.", "Accepted", "Ineffective"),
        ]

        for idx, row in enumerate(controls_seed):
            cid, title, domain, obj, owner_id, freq, reg, nist, mapping, ev_status, eff_status = row
            self.controls[cid] = _ControlRecord(
                id=cid,
                title=title,
                domain=domain,
                objective=obj,
                owner_id=owner_id,
                review_frequency=freq,
                regulatory_reference=reg,
                nist_csf_code=nist,
                nist_mapping_explanation=mapping,
                evidence_status=ev_status,
                effectiveness_status=eff_status,
                created_at=base_ts + timedelta(hours=idx),
            )

        # 25 Evidence Items (EV-001 .. EV-025) including EV-014 Expired, EV-019 Rejected->Replaced v1/v2, CTL-02 Accepted
        evidence_specs: list[tuple[str, str, str, str, UUID, date, date | None, EvidenceStatus, int]] = [
            ("EV-001", "CTL-01", "Q4 Okta & AWS IAM Hardware MFA Policy Export", "Q4 2026", adaeze, today + timedelta(days=14), today + timedelta(days=75), "Accepted", 1),
            ("EV-002", "CTL-01", "NIBSS Settlement Console MFA Enrollment Roster", "Q4 2026", adaeze, today + timedelta(days=10), today + timedelta(days=75), "Accepted", 1),
            ("EV-003", "CTL-02", "Q4 Payment Switch Super-User Access Recertification Matrix", "Q4 2026", adaeze, today + timedelta(days=5), today + timedelta(days=60), "Accepted", 1),
            ("EV-004", "CTL-02", "Signed Treasury Operations Privilege Sign-off Log", "Q4 2026", adaeze, today + timedelta(days=7), today + timedelta(days=60), "Accepted", 1),
            ("EV-005", "CTL-03", "November HR Termination vs. SSO Deprovision Timestamp Reconciliation", "Q4 2026", adaeze, today + timedelta(days=3), today + timedelta(days=30), "Under Review", 1),
            ("EV-006", "CTL-03", "API Service Token Revocation Audit Extract", "Q4 2026", adaeze, today + timedelta(days=2), None, "Requested", 0),
            ("EV-007", "CTL-04", "Lagos Primary & Abuja DR Asset CMDB Snapshot", "Q4 2026", funke, today + timedelta(days=12), today + timedelta(days=45), "Accepted", 1),
            ("EV-008", "CTL-04", "POS Gateway Hardware Serial Registry Export", "Q3 2026", funke, date(2026, 9, 25), date(2026, 12, 20), "Accepted", 1),
            ("EV-009", "CTL-05", "HSM Key Ceremony Minutes & Rotation Schedule", "Q4 2026", funke, today + timedelta(days=4), None, "Requested", 0),
            ("EV-010", "CTL-05", "TLS Certificate Inventory & Expiry Monitor Report", "Q4 2026", funke, today + timedelta(days=6), None, "Requested", 0),
            ("EV-011", "CTL-06", "Daily Encrypted Ledger Snapshot Verification Log", "Q4 2026", chinedu, today + timedelta(days=9), today + timedelta(days=40), "Accepted", 1),
            ("EV-012", "CTL-07", "Cross-Region S3/R2 Replication Lag & Checksum Report", "Q4 2026", chinedu, today + timedelta(days=15), today + timedelta(days=45), "Accepted", 1),
            ("EV-013", "CTL-08", "SIEM High-Severity Alert Escalation SLA Report", "Q4 2026", musa, today + timedelta(days=11), today + timedelta(days=45), "Accepted", 1),
            ("EV-014", "CTL-09", "CBN 24-Hour Cyber Incident Drill Report (Outdated Q2 Artifact)", "Q3 2026", musa, date(2026, 10, 1), date(2026, 10, 15), "Expired", 1),
            ("EV-015", "CTL-09", "ngCERT Escalation Contact Matrix Update", "Q4 2026", musa, today + timedelta(days=1), None, "Requested", 0),
            ("EV-016", "CTL-10", "Ransomware Containment Tabletop Forensic Capture Log", "Q4 2026", musa, today + timedelta(days=18), today + timedelta(days=80), "Accepted", 1),
            ("EV-017", "CTL-10", "EDR Host Isolation Automation Test Transcript", "Q3 2026", musa, date(2026, 9, 28), date(2026, 12, 28), "Accepted", 1),
            ("EV-018", "CTL-11", "NIBSS & KYC Vendor NDPA Compliance Attestation Pack", "Q4 2026", ngozi, today + timedelta(days=20), today + timedelta(days=180), "Accepted", 1),
            ("EV-019", "CTL-06", "Q4 Settlement Ledger Backup Restoration Drill Proof", "Q4 2026", chinedu, today + timedelta(days=2), today + timedelta(days=60), "Submitted", 2),
            ("EV-020", "CTL-12", "BVN/NIN Instant Wallet Onboarding DPIA Package", "Q4 2026", ngozi, today + timedelta(days=6), today + timedelta(days=90), "Submitted", 1),
            ("EV-021", "CTL-13", "GitHub Branch Protection & Dual-Approval CI Audit", "Q4 2026", ngozi, today + timedelta(days=16), today + timedelta(days=45), "Accepted", 1),
            ("EV-022", "CTL-13", "Emergency Hotfix Post-Implementation Review Log", "Q3 2026", ngozi, date(2026, 9, 20), date(2026, 12, 15), "Accepted", 1),
            ("EV-023", "CTL-14", "Cloudflare WAF OWASP Managed Ruleset & Rate-Limit Export", "Q4 2026", adaeze, today + timedelta(days=19), today + timedelta(days=60), "Accepted", 1),
            ("EV-024", "CTL-15", "Weekly Container Image CVE Scan Summary", "Q4 2026", funke, today + timedelta(days=8), today + timedelta(days=30), "Accepted", 1),
            ("EV-025", "CTL-15", "Critical Patch SLA Exception Tracker", "Q4 2026", funke, today + timedelta(days=4), None, "Under Review", 1),
        ]

        for idx, spec in enumerate(evidence_specs):
            eid, cid, title, period, owner_id, due_d, exp_d, status_val, cur_ver = spec
            created_at = base_ts + timedelta(days=idx % 12, hours=2)
            versions: list[_EvidenceVersionRecord] = []

            if eid == "EV-019":
                # Mandatory GRC208 edge case: v1 Rejected with mandatory reason + v2 replacement retained
                versions.append(
                    _EvidenceVersionRecord(
                        id=uuid4(),
                        evidence_id=eid,
                        version_number=1,
                        submission_type="ATTACHMENT",
                        entry_notes="Initial Q4 backup restore screenshot from staging cluster.",
                        external_link="https://vault.paybridge.ng/evidence/ev-019-v1",
                        storage_key=f"evidence/{eid}/v1-staging-restore.pdf",
                        original_filename="paybridge_restore_drill_v1.pdf",
                        submitted_by=owner_id,
                        submitted_at=created_at + timedelta(days=1),
                        review_decision="Rejected",
                        reviewer_id=tunde,
                        reviewer_comment=(
                            "Rejected: Restoration log omits RTO/RPO timestamps and lacks SHA-256 "
                            "checksum verification for the settlement ledger snapshot. Submit signed drill output."
                        ),
                        reviewed_at=created_at + timedelta(days=2),
                    )
                )
                versions.append(
                    _EvidenceVersionRecord(
                        id=uuid4(),
                        evidence_id=eid,
                        version_number=2,
                        submission_type="MULTI",
                        entry_notes=(
                            "Replacement v2: Full production-isolated ledger restore executed in 22m "
                            "(RTO target 30m) with verified SHA-256 ledger checksum."
                        ),
                        external_link="https://vault.paybridge.ng/evidence/ev-019-v2",
                        storage_key=f"evidence/{eid}/v2-signed-rto-drill.pdf",
                        original_filename="paybridge_restore_drill_v2_signed.pdf",
                        submitted_by=owner_id,
                        submitted_at=created_at + timedelta(days=4),
                    )
                )
            elif cur_ver >= 1:
                decision: Literal["Accepted", "Rejected"] | None = (
                    "Accepted" if status_val in ("Accepted", "Expired") else None
                )
                versions.append(
                    _EvidenceVersionRecord(
                        id=uuid4(),
                        evidence_id=eid,
                        version_number=1,
                        submission_type="MULTI",
                        entry_notes=f"Submitted {title} covering PayBridge NG assessment period {period}.",
                        external_link=f"https://vault.paybridge.ng/evidence/{eid.lower()}-v1",
                        storage_key=f"evidence/{eid}/v1-artifact.pdf",
                        original_filename=f"{eid.lower()}_paybridge_artifact.pdf",
                        submitted_by=owner_id,
                        submitted_at=created_at + timedelta(hours=6),
                        review_decision=decision,
                        reviewer_id=tunde if decision else None,
                        reviewer_comment=(
                            "Verified completeness, actor attribution, and assessment period scope."
                            if decision == "Accepted"
                            else None
                        ),
                        reviewed_at=(created_at + timedelta(days=1)) if decision else None,
                    )
                )

            self.evidence[eid] = _EvidenceItemRecord(
                id=eid,
                control_id=cid,
                title=title,
                description=f"Collect verified PayBridge NG compliance evidence for {cid} ({period}).",
                assessment_period=period,
                requested_by=tunde,
                owner_id=owner_id,
                due_date=due_d,
                expiry_date=exp_d,
                status=status_val,
                current_version=cur_ver,
                created_at=created_at,
                versions=versions,
            )

        # Control Effectiveness Tests (note: CTL-02 deliberately NOT tested -> stays 'Not Assessed')
        tests_seed: list[tuple[str, str, str | None, str, str, str, str, Literal["Effective", "Ineffective"]]] = [
            ("TST-01", "CTL-01", "EV-001", "Verify hardware MFA enforcement across 25 active admin sessions.", "25/25 IAM & NIBSS operator logins", "100% logins protected by hardware/TOTP MFA", "25/25 sessions enforced hardware/TOTP MFA; zero bypasses.", "Effective"),
            ("TST-02", "CTL-04", "EV-007", "Reconcile AWS/GCP Lagos & Abuja instances against CMDB asset inventory.", "42 production nodes", "0 untracked compute/HSM instances", "42/42 instances matched CMDB records with active tags.", "Effective"),
            ("TST-03", "CTL-06", "EV-019", "Test database point-in-time recovery against 30m RTO threshold.", "Q3 settlement snapshot", "Restore < 30m with verified ledger checksum", "Initial restore took 49m without checksum verification; failed RTO SLA.", "Ineffective"),
            ("TST-04", "CTL-07", "EV-012", "Compare primary vs. DR backup SHA-256 manifests over 14 days.", "14 daily replication manifests", "100% checksum match & < 15m lag", "14/14 daily manifests matched with median 6m replication lag.", "Effective"),
            ("TST-05", "CTL-08", "EV-013", "Sample 15 high-severity fraud alerts for 15-minute triage SLA.", "15 SIEM P1/P2 alerts", "All 15 acknowledged <= 15 minutes", "15/15 alerts triaged within 9m average.", "Effective"),
            ("TST-06", "CTL-09", "EV-014", "Verify Q4 CBN 24h incident drill execution and notification logs.", "Semi-annual drill register", "Current-quarter signed drill report", "Latest report expired 2026-10-15; Q4 drill overdue.", "Ineffective"),
            ("TST-07", "CTL-10", "EV-016", "Inspect automated host isolation and memory capture script execution.", "2 staging containment simulations", "Isolation < 30m + forensic hash", "Isolated in 11m and generated SHA-256 memory dump.", "Effective"),
            ("TST-08", "CTL-11", "EV-018", "Inspect vendor security questionnaires and NDPA DPAs for top 6 aggregators.", "6 tier-1 payment/KYC vendors", "6 signed DPAs + annual SOC2/ISO review", "All 6 vendor dossiers current and signed.", "Effective"),
            ("TST-09", "CTL-13", "EV-021", "Sample 20 production pull requests on settlement-core repository.", "20 merged PRs in Oct/Nov", "20/20 PRs with peer approval & green CI scan", "20/20 PRs enforced branch protection and dual approval.", "Effective"),
            ("TST-10", "CTL-14", "EV-023", "Run automated burst and SQLi probe test against staging WAF.", "Merchant payout API endpoint", "HTTP 403 WAF block & 429 rate-limit response", "WAF blocked SQLi payloads and enforced 429 rate limits.", "Effective"),
            ("TST-11", "CTL-15", "EV-024", "Inspect Critical CVE age across production container registry.", "12 settlement container images", "0 Critical CVEs open > 7 days", "2 Critical OpenSSL CVEs open 11 days past SLA.", "Ineffective"),
        ]

        for idx, t in enumerate(tests_seed):
            tid, cid, ev_id, proc, samp, exp_res, act_res, concl = t
            self.tests[tid] = _ControlTestRecord(
                id=tid,
                control_id=cid,
                evidence_id=ev_id,
                tested_by=tunde,
                test_procedure=proc,
                sample_examined=samp,
                expected_result=exp_res,
                actual_result=act_res,
                conclusion=concl,
                tested_at=base_ts + timedelta(days=5 + idx),
            )

        # 8 Audit Findings (FND-01 .. FND-08) including FND-04 Overdue & Reopened
        findings_seed: list[tuple[str, str, str | None, str, FindingSeverity, UUID, UUID, str, str, date, FindingStatus, str | None]] = [
            ("FND-01", "CTL-06", "TST-03", "Settlement Backup Restore Exceeded 30-Min RTO SLA", "High", tunde, chinedu, "Automate parallel pg_restore streams and include automated SHA-256 ledger verification.", "Schedule monthly automated restore pipeline dry-runs.", today + timedelta(days=5), "Remediation Submitted", None),
            ("FND-02", "CTL-15", "TST-11", "Critical OpenSSL CVEs Open Beyond 7-Day SLA", "Critical", tunde, funke, "Rebuild base container images with patched OpenSSL and enforce CI image digest gate.", "Block image promotion when Critical CVEs exceed 7 days.", today + timedelta(days=3), "Open", None),
            ("FND-03", "CTL-05", None, "HSM Certificate Expiry Alert Webhook Misconfigured", "Medium", dolapo, funke, "Configure 30/14/7-day expiry alerts from HSM vault to SecOps PagerDuty channel.", "Document alert escalation test output.", today + timedelta(days=12), "Open", None),
            ("FND-04", "CTL-09", "TST-06", "CBN 24-Hour Cyber Incident Drill Expired & Evidence Incomplete", "Critical", tunde, musa, "Execute live Q4 CBN incident escalation tabletop with signed ngCERT template timestamps.", "Ensure compliance and executive sign-off on drill transcript.", date(2026, 11, 10), "Reopened", "Reopened: Submitted tabletop attendance sheet lacked simulated CBN notification form and actual escalation timestamps."),
            ("FND-05", "CTL-03", None, "Delayed VPN Token Revocation for Contractor Offboarding", "High", dolapo, adaeze, "Integrate HRIS termination webhook directly with WireGuard/VPN API for sub-15m revocation.", "Verify zero active sessions remain post-termination.", today - timedelta(days=6), "Closed", None),
            ("FND-06", "CTL-12", None, "Wallet Onboarding DPIA Missing Data Retention Schedule", "Medium", tunde, ngozi, "Add explicit 5-year CBN AML vs. NDPA minimization retention table to DPIA v2.", "Obtain DPO sign-off before production launch.", date(2026, 11, 14), "Open", None),
            ("FND-07", "CTL-11", None, "Sub-Processor Breach Notification Clause Missing in KYC Addendum", "Low", dolapo, ngozi, "Execute standard 24-hour breach notification addendum with KYC partner.", "Upload countersigned addendum to governance vault.", today + timedelta(days=18), "Closed", None),
            ("FND-08", "CTL-02", None, "Legacy Read-Only Switch Role Lacks Quarterly Owner Attribution", "Medium", dolapo, adaeze, "Tag all read-only payment switch accounts with named custodian metadata.", "Include tagged accounts in Q4 CTL-02 recertification.", today + timedelta(days=9), "Remediation Submitted", None),
        ]

        for idx, f in enumerate(findings_seed):
            fid, cid, tid, title, sev, raised_by, owner_id, cap, rec, due_d, st, reopen_r = f
            rec_obj = _FindingRecord(
                id=fid,
                control_id=cid,
                control_test_id=tid,
                title=title,
                severity=sev,
                raised_by=raised_by,
                owner_id=owner_id,
                corrective_action_plan=cap,
                recommendations=rec,
                due_date=due_d,
                status=st,
                created_at=base_ts + timedelta(days=2 + idx),
                reopen_reason=reopen_r,
            )
            if st == "Remediation Submitted":
                rec_obj.remediation_notes = "Remediation deployed to staging & production clusters; awaiting independent verification."
                rec_obj.remediation_link = f"https://vault.paybridge.ng/capa/{fid.lower()}-proof"
                rec_obj.remediation_storage_key = f"capa/{fid}/remediation-proof.pdf"
            elif st == "Closed":
                rec_obj.remediation_notes = "Automated control hook deployed and verified across sample population."
                rec_obj.remediation_link = f"https://vault.paybridge.ng/capa/{fid.lower()}-verified"
                rec_obj.verified_by = tunde if owner_id != tunde else dolapo
                rec_obj.closed_at = base_ts + timedelta(days=12 + idx)
            self.findings[fid] = rec_obj

        # Initial Notification & Audit Trail Events
        self.notifications.extend([
            _NotificationRecord(
                id=uuid4(),
                trigger_type="EVIDENCE_REJECTED",
                recipients=["chinedu.obi@paybridge.ng"],
                subject="EV-019 v1 Rejected — Replacement Required for CTL-06",
                summary="Tunde Bakare rejected EV-019 v1 due to missing RTO/RPO timestamps and checksums; v1 retained.",
                related_entity_id="EV-019",
                created_at=base_ts + timedelta(days=6),
            ),
            _NotificationRecord(
                id=uuid4(),
                trigger_type="FINDING_REOPENED",
                recipients=["musa.danjuma@paybridge.ng"],
                subject="FND-04 Reopened — Inadequate Remediation (Overdue CAPA)",
                summary="Tunde Bakare reopened FND-04: submitted tabletop lacked simulated CBN notification form.",
                related_entity_id="FND-04",
                created_at=base_ts + timedelta(days=11),
            ),
            _NotificationRecord(
                id=uuid4(),
                trigger_type="CASE_COMPLETED_WITH_SOLUTION",
                recipients=["dolapo.johnson@paybridge.ng"],
                subject="FND-05 Verified Complete — HRIS Webhook Token Revocation Deployed",
                summary="Verified solution delivered to original submitter: HRIS webhook revokes VPN/SSO tokens in <15m.",
                related_entity_id="FND-05",
                created_at=base_ts + timedelta(days=14),
            ),
        ])

        self.audit_logs.extend([
            _AuditRecord(
                id=uuid4(),
                actor_id=tunde,
                actor_name="Tunde Bakare",
                actor_role="EVIDENCE_REVIEWER",
                action="EVIDENCE_REJECTED",
                target_type="evidence_item",
                target_id="EV-019",
                summary="Rejected EV-019 v1 with written rationale; version v1 preserved.",
                created_at=base_ts + timedelta(days=6),
            ),
            _AuditRecord(
                id=uuid4(),
                actor_id=chinedu,
                actor_name="Chinedu Obi",
                actor_role="CONTROL_OWNER",
                action="EVIDENCE_VERSION_SUBMITTED",
                target_type="evidence_item",
                target_id="EV-019",
                summary="Uploaded replacement v2 for EV-019 while retaining v1 history and rejection comment.",
                created_at=base_ts + timedelta(days=8),
            ),
            _AuditRecord(
                id=uuid4(),
                actor_id=tunde,
                actor_name="Tunde Bakare",
                actor_role="EVIDENCE_REVIEWER",
                action="FINDING_REOPENED",
                target_type="finding",
                target_id="FND-04",
                summary="Reopened FND-04 due to incomplete CBN 24-hour notification drill evidence.",
                created_at=base_ts + timedelta(days=11),
            ),
            _AuditRecord(
                id=uuid4(),
                actor_id=samuel,
                actor_name="Samuel Okunribido",
                actor_role="SUPER_ADMIN",
                action="POLICY_VERIFIED",
                target_type="system",
                target_id="REMEDIATEHQ",
                summary="Verified 24h User / 12h Admin non-sliding session policy and SoD guards active.",
                created_at=base_ts + timedelta(days=15),
            ),
        ])
        self._seeded = True


_grc_store = _GrcStore()


def _ensure_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def _open_grc_db_session() -> Session | None:
    """Open a validated SQLAlchemy session when DATABASE_URL is configured."""
    settings = get_settings()
    if not has_configured_database_url():
        if settings.ENVIRONMENT.strip().lower() in ("development", "dev", "local", "test", "testing"):
            _grc_store.ensure_seeded_locked()
            return None
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="DATABASE_URL must be configured in non-development environments.",
        )
    try:
        engine = get_engine()
        Base.metadata.create_all(bind=engine)
        return get_session_factory()()
    except (RuntimeError, SQLAlchemyError) as exc:
        if settings.ENVIRONMENT.strip().lower() in ("development", "dev", "local"):
            _grc_store.ensure_seeded_locked()
            return None
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Compliance database unavailable: {exc}",
        ) from exc


def _ensure_db_user_row(
    db: Session,
    user_id: UUID | None,
    users_by_id: dict[UUID, UserSummary],
    fallback_user: AuthenticatedUserRead | None = None,
) -> None:
    """Ensure a referenced user row exists in PostgreSQL/SQLite before inserting FK rows."""
    if user_id is None or db.get(User, user_id) is not None:
        return
    u = users_by_id.get(user_id)
    if u is not None:
        existing_email = db.scalar(select(User).where(User.email == u.email))
        if existing_email is None:
            db.add(
                User(
                    id=u.id,
                    email=u.email,
                    full_name=u.full_name,
                    role=u.role,
                    domain_specialty=u.domain_specialty,
                    is_active=True,
                )
            )
            db.flush()
    elif fallback_user is not None and fallback_user.id == user_id:
        existing_email = db.scalar(select(User).where(User.email == fallback_user.email))
        if existing_email is None:
            db.add(
                User(
                    id=fallback_user.id,
                    email=fallback_user.email,
                    full_name=fallback_user.full_name,
                    role=fallback_user.role,
                    domain_specialty=fallback_user.domain_specialty,
                    is_active=True,
                )
            )
            db.flush()


def _hydrate_store_from_db_locked(db: Session) -> None:
    """Load controls, evidence, versions, tests, findings, and audit logs from DB into _grc_store."""
    db_users = {u.id: u for u in db.execute(select(User)).scalars().all()}
    versions_by_ev: dict[str, list[_EvidenceVersionRecord]] = {}
    for v in db.execute(
        select(EvidenceVersion).order_by(EvidenceVersion.version_number.asc())
    ).scalars().all():
        versions_by_ev.setdefault(v.evidence_id, []).append(
            _EvidenceVersionRecord(
                id=v.id,
                evidence_id=v.evidence_id,
                version_number=v.version_number,
                submission_type=v.submission_type,  # type: ignore[arg-type]
                entry_notes=v.entry_notes,
                external_link=v.external_link,
                storage_key=v.storage_key,
                original_filename=v.original_filename,
                submitted_by=v.submitted_by,
                submitted_at=_ensure_utc(v.submitted_at),
                review_decision=v.review_decision,  # type: ignore[arg-type]
                reviewer_id=v.reviewer_id,
                reviewer_comment=v.reviewer_comment,
                reviewed_at=_ensure_utc(v.reviewed_at) if v.reviewed_at else None,
            )
        )

    _grc_store.controls.clear()
    for c in db.execute(select(Control)).scalars().all():
        _grc_store.controls[c.id] = _ControlRecord(
            id=c.id,
            title=c.title,
            domain=c.domain,  # type: ignore[arg-type]
            objective=c.objective,
            owner_id=c.owner_id,
            review_frequency=c.review_frequency,
            regulatory_reference=c.regulatory_reference,
            nist_csf_code=c.nist_csf_code,
            nist_mapping_explanation=c.nist_mapping_explanation,
            evidence_status=c.evidence_status,  # type: ignore[arg-type]
            effectiveness_status=c.effectiveness_status,  # type: ignore[arg-type]
            created_at=_ensure_utc(c.created_at),
        )

    _grc_store.evidence.clear()
    for e in db.execute(select(EvidenceItem)).scalars().all():
        _grc_store.evidence[e.id] = _EvidenceItemRecord(
            id=e.id,
            control_id=e.control_id,
            title=e.title,
            description=e.description,
            assessment_period=e.assessment_period,
            requested_by=e.requested_by,
            owner_id=e.owner_id,
            due_date=e.due_date,
            expiry_date=e.expiry_date,
            status=e.status,  # type: ignore[arg-type]
            current_version=e.current_version,
            created_at=_ensure_utc(e.created_at),
            versions=versions_by_ev.get(e.id, []),
        )

    _grc_store.tests.clear()
    for t in db.execute(select(ControlTest)).scalars().all():
        _grc_store.tests[t.id] = _ControlTestRecord(
            id=t.id,
            control_id=t.control_id,
            evidence_id=t.evidence_id,
            tested_by=t.tested_by,
            test_procedure=t.test_procedure,
            sample_examined=t.sample_examined,
            expected_result=t.expected_result,
            actual_result=t.actual_result,
            conclusion=t.conclusion,  # type: ignore[arg-type]
            tested_at=_ensure_utc(t.tested_at),
        )

    _grc_store.findings.clear()
    for f in db.execute(select(Finding)).scalars().all():
        _grc_store.findings[f.id] = _FindingRecord(
            id=f.id,
            control_id=f.control_id,
            control_test_id=f.control_test_id,
            title=f.title,
            severity=f.severity,  # type: ignore[arg-type]
            raised_by=f.raised_by,
            owner_id=f.owner_id,
            corrective_action_plan=f.corrective_action_plan,
            recommendations=f.recommendations,
            due_date=f.due_date,
            status=f.status,  # type: ignore[arg-type]
            created_at=_ensure_utc(f.created_at),
            remediation_notes=f.remediation_notes,
            remediation_storage_key=f.remediation_storage_key,
            remediation_link=f.remediation_link,
            verified_by=f.verified_by,
            reopen_reason=f.reopen_reason,
            closed_at=_ensure_utc(f.closed_at) if f.closed_at else None,
        )

    _grc_store.audit_logs.clear()
    for a in db.execute(select(AuditLog).order_by(AuditLog.created_at.asc())).scalars().all():
        actor_name = db_users[a.actor_id].full_name if a.actor_id in db_users else "System"
        _grc_store.audit_logs.append(
            _AuditRecord(
                id=a.id,
                actor_id=a.actor_id,
                actor_name=actor_name,
                actor_role=a.actor_role,
                action=a.action,
                target_type=a.target_type,
                target_id=a.target_id,
                summary=a.summary,
                created_at=_ensure_utc(a.created_at),
            )
        )


def _ensure_db_seeded_and_hydrated_locked(db: Session) -> None:
    """Seed PayBridge NG baseline into empty DB once, then hydrate runtime store."""
    seed_users = list_directory_users()
    user_id_map: dict[UUID, UUID] = {}
    for u in seed_users:
        existing = db.scalar(select(User).where((User.id == u.id) | (User.email == u.email)))
        if existing is None:
            db.add(
                User(
                    id=u.id,
                    email=u.email,
                    full_name=u.full_name,
                    role=u.role,
                    domain_specialty=u.domain_specialty,
                    is_active=True,
                )
            )
            user_id_map[u.id] = u.id
        else:
            user_id_map[u.id] = existing.id
    db.flush()

    control_count = int(db.scalar(select(func.count()).select_from(Control)) or 0)
    if control_count == 0:
        if not _grc_store.controls:
            _grc_store._seed_paybridge_dataset_locked()

        def ruid(uid: UUID) -> UUID:
            return user_id_map.get(uid, uid)

        def ropt(uid: UUID | None) -> UUID | None:
            return None if uid is None else ruid(uid)

        for c in _grc_store.controls.values():
            db.add(
                Control(
                    id=c.id,
                    title=c.title,
                    domain=c.domain,
                    objective=c.objective,
                    owner_id=ruid(c.owner_id),
                    review_frequency=c.review_frequency,
                    regulatory_reference=c.regulatory_reference,
                    nist_csf_code=c.nist_csf_code,
                    nist_mapping_explanation=c.nist_mapping_explanation,
                    evidence_status=c.evidence_status,
                    effectiveness_status=c.effectiveness_status,
                    created_at=c.created_at,
                )
            )
        db.flush()

        for e in _grc_store.evidence.values():
            db.add(
                EvidenceItem(
                    id=e.id,
                    control_id=e.control_id,
                    title=e.title,
                    description=e.description,
                    assessment_period=e.assessment_period,
                    requested_by=ruid(e.requested_by),
                    owner_id=ruid(e.owner_id),
                    due_date=e.due_date,
                    expiry_date=e.expiry_date,
                    status=e.status,
                    current_version=e.current_version,
                    created_at=e.created_at,
                )
            )
        db.flush()

        for e in _grc_store.evidence.values():
            for v in e.versions:
                db.add(
                    EvidenceVersion(
                        id=v.id,
                        evidence_id=v.evidence_id,
                        version_number=v.version_number,
                        submission_type=v.submission_type,
                        entry_notes=v.entry_notes,
                        external_link=v.external_link,
                        storage_key=v.storage_key,
                        original_filename=v.original_filename,
                        submitted_by=ruid(v.submitted_by),
                        submitted_at=v.submitted_at,
                        review_decision=v.review_decision,
                        reviewer_id=ropt(v.reviewer_id),
                        reviewer_comment=v.reviewer_comment,
                        reviewed_at=v.reviewed_at,
                    )
                )
        db.flush()

        for t in _grc_store.tests.values():
            db.add(
                ControlTest(
                    id=t.id,
                    control_id=t.control_id,
                    evidence_id=t.evidence_id,
                    tested_by=ruid(t.tested_by),
                    test_procedure=t.test_procedure,
                    sample_examined=t.sample_examined,
                    expected_result=t.expected_result,
                    actual_result=t.actual_result,
                    conclusion=t.conclusion,
                    tested_at=t.tested_at,
                )
            )
        db.flush()

        for f in _grc_store.findings.values():
            db.add(
                Finding(
                    id=f.id,
                    control_id=f.control_id,
                    control_test_id=f.control_test_id,
                    title=f.title,
                    severity=f.severity,
                    raised_by=ruid(f.raised_by),
                    owner_id=ruid(f.owner_id),
                    corrective_action_plan=f.corrective_action_plan,
                    recommendations=f.recommendations,
                    due_date=f.due_date,
                    status=f.status,
                    remediation_notes=f.remediation_notes,
                    remediation_storage_key=f.remediation_storage_key,
                    remediation_link=f.remediation_link,
                    verified_by=ropt(f.verified_by),
                    reopen_reason=f.reopen_reason,
                    closed_at=f.closed_at,
                    created_at=f.created_at,
                )
            )

        for a in _grc_store.audit_logs:
            db.add(
                AuditLog(
                    id=a.id,
                    actor_id=ropt(a.actor_id),
                    actor_role=a.actor_role,
                    action=a.action,
                    target_type=a.target_type,
                    target_id=a.target_id,
                    summary=a.summary,
                    created_at=a.created_at,
                )
            )
        db.commit()
    else:
        db.commit()

    _hydrate_store_from_db_locked(db)


def _refresh_store_from_db_locked() -> None:
    """Hydrate _grc_store from live SQLAlchemy database when configured."""
    db = _open_grc_db_session()
    if db is not None:
        try:
            _ensure_db_seeded_and_hydrated_locked(db)
        finally:
            db.close()
    else:
        _grc_store.ensure_seeded_locked()


def warmup_store_on_startup() -> None:
    """Best-effort startup warm-up so uvicorn starts cleanly even if DB is transiently unreachable."""
    try:
        with _grc_store.lock:
            _refresh_store_from_db_locked()
    except Exception as exc:
        logger.warning("Deferred GRC store warm-up (database not ready yet): %s", exc)


def _add_audit_log_db(db: Session | None, record: _AuditRecord) -> None:
    """Stage an AuditLog ORM row when database persistence is active."""
    if db is None:
        return
    db.add(
        AuditLog(
            id=record.id,
            actor_id=record.actor_id,
            actor_role=record.actor_role,
            action=record.action,
            target_type=record.target_type,
            target_id=record.target_id[:40],
            summary=record.summary,
            created_at=record.created_at,
        )
    )


def _user_lookup() -> dict[UUID, UserSummary]:
    return {u.id: u for u in list_directory_users()}


def _serialize_control(rec: _ControlRecord, users_by_id: dict[UUID, UserSummary]) -> ControlDetail:
    owner = users_by_id.get(rec.owner_id)
    return ControlDetail(
        id=rec.id,
        title=rec.title,
        domain=rec.domain,
        objective=rec.objective,
        owner_id=rec.owner_id,
        owner_name=owner.full_name if owner else "Assigned Owner",
        owner_email=owner.email if owner else "owner@paybridge.ng",
        review_frequency=rec.review_frequency,
        regulatory_reference=rec.regulatory_reference,
        nist_csf_code=rec.nist_csf_code,
        nist_mapping_explanation=rec.nist_mapping_explanation,
        evidence_status=rec.evidence_status,
        effectiveness_status=rec.effectiveness_status,
        created_at=rec.created_at,
    )


def _serialize_evidence(
    rec: _EvidenceItemRecord,
    controls: dict[str, _ControlRecord],
    users_by_id: dict[UUID, UserSummary],
    today: date,
) -> EvidenceItemRead:
    ctl = controls[rec.control_id]
    req_by = users_by_id.get(rec.requested_by)
    owner = users_by_id.get(rec.owner_id)
    is_expired = rec.status == "Expired" or (
        rec.expiry_date is not None and rec.expiry_date < today and rec.status != "Accepted"
    )
    if rec.expiry_date is not None and rec.expiry_date < today and rec.status == "Expired":
        is_expired = True
    elif rec.expiry_date is not None and rec.expiry_date < today:
        is_expired = True

    versions = [
        EvidenceVersionRead(
            id=v.id,
            evidence_id=v.evidence_id,
            version_number=v.version_number,
            submission_type=v.submission_type,
            entry_notes=v.entry_notes,
            external_link=v.external_link,
            storage_key=v.storage_key,
            original_filename=v.original_filename,
            submitted_by=v.submitted_by,
            submitted_by_name=(
                users_by_id[v.submitted_by].full_name
                if v.submitted_by in users_by_id
                else "Owner"
            ),
            submitted_at=v.submitted_at,
            review_decision=v.review_decision,
            reviewer_id=v.reviewer_id,
            reviewer_name=(
                users_by_id[v.reviewer_id].full_name
                if v.reviewer_id and v.reviewer_id in users_by_id
                else None
            ),
            reviewer_comment=v.reviewer_comment,
            reviewed_at=v.reviewed_at,
        )
        for v in sorted(rec.versions, key=lambda item: item.version_number, reverse=True)
    ]

    return EvidenceItemRead(
        id=rec.id,
        control_id=rec.control_id,
        control_title=ctl.title,
        nist_csf_code=ctl.nist_csf_code,
        domain=ctl.domain,
        title=rec.title,
        description=rec.description,
        assessment_period=rec.assessment_period,
        requested_by=rec.requested_by,
        requested_by_name=req_by.full_name if req_by else "Reviewer",
        owner_id=rec.owner_id,
        owner_name=owner.full_name if owner else "Owner",
        due_date=rec.due_date,
        expiry_date=rec.expiry_date,
        status=rec.status,
        current_version=rec.current_version,
        is_expired=is_expired,
        versions=versions,
        created_at=rec.created_at,
    )


def _serialize_test(
    rec: _ControlTestRecord,
    controls: dict[str, _ControlRecord],
    users_by_id: dict[UUID, UserSummary],
) -> ControlTestRead:
    ctl = controls[rec.control_id]
    tester = users_by_id.get(rec.tested_by)
    return ControlTestRead(
        id=rec.id,
        control_id=rec.control_id,
        control_title=ctl.title,
        nist_csf_code=ctl.nist_csf_code,
        evidence_id=rec.evidence_id,
        tested_by=rec.tested_by,
        tested_by_name=tester.full_name if tester else "Reviewer",
        test_procedure=rec.test_procedure,
        sample_examined=rec.sample_examined,
        expected_result=rec.expected_result,
        actual_result=rec.actual_result,
        conclusion=rec.conclusion,
        tested_at=rec.tested_at,
    )


def _serialize_finding(
    rec: _FindingRecord,
    controls: dict[str, _ControlRecord],
    users_by_id: dict[UUID, UserSummary],
    today: date,
) -> FindingRead:
    ctl = controls[rec.control_id]
    raiser = users_by_id.get(rec.raised_by)
    owner = users_by_id.get(rec.owner_id)
    verifier = users_by_id.get(rec.verified_by) if rec.verified_by else None
    sla_due_at, sla_rem_sec, sla_rem_hrs, is_overdue, sla_label = compute_capa_sla_snapshot(
        rec.due_date, rec.status
    )
    return FindingRead(
        id=rec.id,
        control_id=rec.control_id,
        control_title=ctl.title,
        nist_csf_code=ctl.nist_csf_code,
        control_test_id=rec.control_test_id,
        title=rec.title,
        severity=rec.severity,
        raised_by=rec.raised_by,
        raised_by_name=raiser.full_name if raiser else "Submitter",
        raised_by_email=raiser.email if raiser else "submitter@paybridge.ng",
        owner_id=rec.owner_id,
        owner_name=owner.full_name if owner else "Owner",
        corrective_action_plan=rec.corrective_action_plan,
        recommendations=rec.recommendations,
        due_date=rec.due_date,
        status=rec.status,
        is_overdue=is_overdue,
        sla_due_at=sla_due_at,
        sla_remaining_seconds=sla_rem_sec,
        sla_remaining_hours=sla_rem_hrs,
        sla_label=sla_label,
        remediation_notes=rec.remediation_notes,
        remediation_storage_key=rec.remediation_storage_key,
        remediation_link=rec.remediation_link,
        verified_by=rec.verified_by,
        verified_by_name=verifier.full_name if verifier else None,
        reopen_reason=rec.reopen_reason,
        closed_at=rec.closed_at,
        created_at=rec.created_at,
    )


def _auto_assign_owner_locked(
    domain: str,
    fallback_owner_id: UUID,
    users_by_id: dict[UUID, UserSummary],
    preferred_owner_id: UUID | None = None,
) -> UserSummary:
    """Match control domain to eligible owners and pick lowest open/overdue workload."""
    if preferred_owner_id is not None and preferred_owner_id in users_by_id:
        return users_by_id[preferred_owner_id]

    eligible = [
        u
        for u in users_by_id.values()
        if u.role == "CONTROL_OWNER" and u.domain_specialty == domain
    ]
    if not eligible:
        eligible = [u for u in users_by_id.values() if u.role == "CONTROL_OWNER"]
    if not eligible:
        if fallback_owner_id in users_by_id:
            return users_by_id[fallback_owner_id]
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="No eligible owner available for auto-assignment.",
        )

    def _open_workload(uid: UUID) -> int:
        ev_load = sum(
            1
            for e in _grc_store.evidence.values()
            if e.owner_id == uid and e.status in ("Requested", "Rejected", "Expired")
        )
        fnd_load = sum(
            1
            for f in _grc_store.findings.values()
            if f.owner_id == uid and f.status in ("Open", "Reopened")
        )
        return ev_load + fnd_load

    return min(eligible, key=lambda u: (_open_workload(u.id), u.full_name))


def _compute_pinned_newest_task(
    current_user_id: UUID,
    evidence_items: list[EvidenceItemRead],
    findings: list[FindingRead],
    controls: dict[str, _ControlRecord],
    today: date,
) -> PinnedTaskCard | None:
    """Select the newest assigned actionable task for the user (falling back to newest overall)."""
    candidates: list[tuple[datetime, PinnedTaskCard]] = []

    def _collect(only_user: bool) -> None:
        for ev in evidence_items:
            if ev.status not in ("Requested", "Rejected", "Expired"):
                continue
            if only_user and ev.owner_id != current_user_id:
                continue
            candidates.append(
                (
                    ev.created_at,
                    PinnedTaskCard(
                        task_id=ev.id,
                        task_type="EVIDENCE_REQUEST",
                        control_id=ev.control_id,
                        nist_csf_code=controls[ev.control_id].nist_csf_code,
                        title=ev.title,
                        description=ev.description,
                        owner_id=ev.owner_id,
                        owner_name=ev.owner_name,
                        due_date=ev.due_date,
                        status=ev.status,
                        days_until_due=(ev.due_date - today).days,
                        action_href=f"/evidence?highlight={ev.id}",
                    ),
                )
            )
        for fnd in findings:
            if fnd.status not in ("Open", "Reopened"):
                continue
            if only_user and fnd.owner_id != current_user_id:
                continue
            candidates.append(
                (
                    fnd.created_at,
                    PinnedTaskCard(
                        task_id=fnd.id,
                        task_type="CAPA_FINDING",
                        control_id=fnd.control_id,
                        nist_csf_code=controls[fnd.control_id].nist_csf_code,
                        title=fnd.title,
                        description=fnd.corrective_action_plan,
                        owner_id=fnd.owner_id,
                        owner_name=fnd.owner_name,
                        due_date=fnd.due_date,
                        status=fnd.status,
                        days_until_due=(fnd.due_date - today).days,
                        action_href=f"/findings?highlight={fnd.id}",
                    ),
                )
            )

    _collect(only_user=True)
    if not candidates:
        _collect(only_user=False)
    if not candidates:
        return None
    candidates.sort(key=lambda item: item[0], reverse=True)
    return candidates[0][1]


def get_dashboard_summary(
    session: SessionInfoResponse,
    owner_id: UUID | None = None,
    assessment_period: str | None = None,
    status_filter: str | None = None,
) -> DashboardSummaryResponse:
    """Compute role-aware dashboard KPIs, pinned task, and filtered GRC records."""
    today = _today_wat()

    with _grc_store.lock:
        _refresh_store_from_db_locked()
        users_by_id = _user_lookup()
        all_controls = [
            _serialize_control(c, users_by_id)
            for c in sorted(_grc_store.controls.values(), key=lambda x: x.id)
        ]
        all_evidence = [
            _serialize_evidence(e, _grc_store.controls, users_by_id, today)
            for e in sorted(_grc_store.evidence.values(), key=lambda x: x.created_at, reverse=True)
        ]
        all_findings = [
            _serialize_finding(f, _grc_store.controls, users_by_id, today)
            for f in sorted(_grc_store.findings.values(), key=lambda x: x.created_at, reverse=True)
        ]

        pinned = _compute_pinned_newest_task(
            session.user.id,
            all_evidence,
            all_findings,
            _grc_store.controls,
            today,
        )

        # Apply filters consistently across controls, evidence, and findings
        filtered_evidence = [
            e
            for e in all_evidence
            if (owner_id is None or e.owner_id == owner_id)
            and (not assessment_period or e.assessment_period == assessment_period)
            and (not status_filter or e.status == status_filter)
        ]
        filtered_findings = [
            f
            for f in all_findings
            if (owner_id is None or f.owner_id == owner_id)
            and (not status_filter or f.status == status_filter)
        ]
        filtered_controls = [
            c
            for c in all_controls
            if (owner_id is None or c.owner_id == owner_id)
            and (
                not status_filter
                or c.evidence_status == status_filter
                or c.effectiveness_status == status_filter
            )
        ]

        kpis = DashboardKpis(
            total_controls=len(filtered_controls),
            outstanding_requests=sum(1 for e in filtered_evidence if e.status == "Requested"),
            expired_or_rejected_evidence=sum(
                1
                for e in filtered_evidence
                if e.is_expired or e.status == "Rejected" or any(v.review_decision == "Rejected" for v in e.versions)
            ),
            controls_effective=sum(
                1 for c in filtered_controls if c.effectiveness_status == "Effective"
            ),
            controls_ineffective=sum(
                1 for c in filtered_controls if c.effectiveness_status == "Ineffective"
            ),
            controls_not_assessed=sum(
                1 for c in filtered_controls if c.effectiveness_status == "Not Assessed"
            ),
            open_findings=sum(1 for f in filtered_findings if f.status != "Closed"),
            overdue_capas=sum(1 for f in filtered_findings if f.is_overdue),
        )

        periods = sorted({e.assessment_period for e in all_evidence}, reverse=True)
        statuses = sorted(
            {e.status for e in all_evidence}
            | {f.status for f in all_findings}
            | {c.effectiveness_status for c in all_controls}
        )

        notifications = [
            NotificationEventRead(
                id=n.id,
                trigger_type=n.trigger_type,
                recipients=list(n.recipients),
                subject=n.subject,
                summary=n.summary,
                related_entity_id=n.related_entity_id,
                created_at=n.created_at,
            )
            for n in sorted(_grc_store.notifications, key=lambda x: x.created_at, reverse=True)[:15]
        ]
        audit_entries = [
            AuditLogRead(
                id=a.id,
                actor_id=a.actor_id,
                actor_name=a.actor_name,
                actor_role=a.actor_role,
                action=a.action,
                target_type=a.target_type,
                target_id=a.target_id,
                summary=a.summary,
                created_at=a.created_at,
            )
            for a in sorted(_grc_store.audit_logs, key=lambda x: x.created_at, reverse=True)[:20]
        ]

    return DashboardSummaryResponse(
        pinned_newest_task=pinned,
        kpis=kpis,
        filter_options=DashboardFilterOptions(
            owners=list_directory_users(),
            assessment_periods=periods,
            statuses=statuses,
        ),
        controls=filtered_controls,
        evidence_items=filtered_evidence,
        findings=filtered_findings,
        recent_notifications=notifications,
        recent_audit_logs=audit_entries,
    )


def list_controls(
    domain: str | None = None,
    effectiveness_status: str | None = None,
    owner_id: UUID | None = None,
) -> list[ControlDetail]:
    with _grc_store.lock:
        _refresh_store_from_db_locked()
        users_by_id = _user_lookup()
        rows = [
            _serialize_control(c, users_by_id)
            for c in sorted(_grc_store.controls.values(), key=lambda x: x.id)
        ]
    return [
        c
        for c in rows
        if (not domain or c.domain == domain)
        and (not effectiveness_status or c.effectiveness_status == effectiveness_status)
        and (owner_id is None or c.owner_id == owner_id)
    ]


def create_control(payload: ControlCreate, session: SessionInfoResponse) -> ControlDetail:
    if session.user.role not in ("ADMIN", "SUPER_ADMIN", "EVIDENCE_REVIEWER"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Admin, Super-Admin, or Evidence Reviewer can register new controls.",
        )

    users_by_id = _user_lookup()
    if payload.owner_id not in users_by_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assigned owner not found.")

    with _grc_store.lock:
        db = _open_grc_db_session()
        try:
            if db is not None:
                _ensure_db_seeded_and_hydrated_locked(db)
            ctl_id = payload.id.strip().upper() if payload.id else f"CTL-{len(_grc_store.controls) + 1:02d}"
            if ctl_id in _grc_store.controls:
                raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"Control {ctl_id} already exists.")

            now = datetime.now(timezone.utc)
            rec = _ControlRecord(
                id=ctl_id,
                title=payload.title.strip(),
                domain=payload.domain,
                objective=payload.objective.strip(),
                owner_id=payload.owner_id,
                review_frequency=payload.review_frequency.strip(),
                regulatory_reference=payload.regulatory_reference.strip(),
                nist_csf_code=payload.nist_csf_code.strip().upper(),
                nist_mapping_explanation=payload.nist_mapping_explanation.strip(),
                evidence_status="Requested",
                effectiveness_status="Not Assessed",
                created_at=now,
            )
            audit_rec = _AuditRecord(
                id=uuid4(),
                actor_id=session.user.id,
                actor_name=session.user.full_name,
                actor_role=session.user.role,
                action="CONTROL_CREATED",
                target_type="control",
                target_id=ctl_id,
                summary=f"Registered control {ctl_id} ({rec.nist_csf_code}) assigned to {users_by_id[payload.owner_id].full_name}.",
                created_at=now,
            )
            if db is not None:
                _ensure_db_user_row(db, payload.owner_id, users_by_id)
                _ensure_db_user_row(db, session.user.id, users_by_id, session.user)
                db.add(
                    Control(
                        id=rec.id,
                        title=rec.title,
                        domain=rec.domain,
                        objective=rec.objective,
                        owner_id=rec.owner_id,
                        review_frequency=rec.review_frequency,
                        regulatory_reference=rec.regulatory_reference,
                        nist_csf_code=rec.nist_csf_code,
                        nist_mapping_explanation=rec.nist_mapping_explanation,
                        evidence_status=rec.evidence_status,
                        effectiveness_status=rec.effectiveness_status,
                        created_at=rec.created_at,
                    )
                )
                _add_audit_log_db(db, audit_rec)
                db.commit()

            _grc_store.controls[ctl_id] = rec
            _grc_store.audit_logs.append(audit_rec)
            return _serialize_control(rec, users_by_id)
        except Exception:
            if db is not None:
                db.rollback()
            raise
        finally:
            if db is not None:
                db.close()


def list_evidence_items(
    status_filter: str | None = None,
    assessment_period: str | None = None,
    owner_id: UUID | None = None,
) -> list[EvidenceItemRead]:
    today = _today_wat()
    with _grc_store.lock:
        _refresh_store_from_db_locked()
        users_by_id = _user_lookup()
        rows = [
            _serialize_evidence(e, _grc_store.controls, users_by_id, today)
            for e in sorted(_grc_store.evidence.values(), key=lambda x: x.created_at, reverse=True)
        ]
    return [
        e
        for e in rows
        if (not status_filter or e.status == status_filter)
        and (not assessment_period or e.assessment_period == assessment_period)
        and (owner_id is None or e.owner_id == owner_id)
    ]


def list_my_submitted_cases(session: SessionInfoResponse) -> list[EvidenceItemRead]:
    """Return intake cases / evidence requests submitted by the authenticated caller."""
    today = _today_wat()
    with _grc_store.lock:
        _refresh_store_from_db_locked()
        users_by_id = _user_lookup()
        rows = [
            _serialize_evidence(e, _grc_store.controls, users_by_id, today)
            for e in sorted(_grc_store.evidence.values(), key=lambda x: x.created_at, reverse=True)
            if e.requested_by == session.user.id
        ]
    return rows


async def create_multimodal_intake(
    payload: MultiModalIntakeRequest,
    session: SessionInfoResponse,
) -> EvidenceItemRead:
    """Create multi-modal intake / evidence request, auto-assign owner, and notify Admins + Owner."""
    if session.user.role == "READ_ONLY_AUDITOR":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Read-only auditors cannot initiate evidence requests or intake cases.",
        )
    if getattr(session.user, "requires_privacy_consent", False):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Please sign the Data Use & Privacy Agreement before submitting cases or uploading data.",
        )

    validated_link: str | None = None
    if payload.external_link and payload.external_link.strip():
        validated_link = validate_https_evidence_url(payload.external_link)

    users_by_id = _user_lookup()
    today = _today_wat()
    now = datetime.now(timezone.utc)

    with _grc_store.lock:
        db = _open_grc_db_session()
        try:
            if db is not None:
                _ensure_db_seeded_and_hydrated_locked(db)
            ctl = _grc_store.controls.get(payload.control_id) if payload.control_id else None
            if ctl is None and payload.control_id:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Control '{payload.control_id}' not found.",
                )
            if ctl is None:
                ordered_controls = sorted(_grc_store.controls.values(), key=lambda c: c.id)
                if payload.domain:
                    ctl = next((c for c in ordered_controls if c.domain == payload.domain), None)
                if ctl is None and ordered_controls:
                    ctl = ordered_controls[0]
            if ctl is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="No active control is configured to route this case.",
                )

            assigned_owner = _auto_assign_owner_locked(
                domain=ctl.domain,
                fallback_owner_id=ctl.owner_id,
                users_by_id=users_by_id,
                preferred_owner_id=payload.preferred_owner_id,
            )

            ev_id = f"EV-{len(_grc_store.evidence) + 1:03d}"
            has_artifact = bool(
                (payload.entry_notes and payload.entry_notes.strip())
                or validated_link
                or (payload.original_filename and payload.original_filename.strip())
            )
            initial_status: EvidenceStatus = "Submitted" if has_artifact else "Requested"
            versions: list[_EvidenceVersionRecord] = []

            if has_artifact:
                sub_type: SubmissionType = payload.submission_type or "MULTI"
                stored_key: str | None = None
                clean_name: str | None = None
                if payload.original_filename and payload.original_filename.strip():
                    stored = store_private_attachment(
                        category="evidence",
                        entity_id=ev_id,
                        original_filename=payload.original_filename,
                        content_base64=payload.attachment_content_base64,
                        content_type=payload.attachment_mime_type,
                    )
                    stored_key = stored.storage_key
                    clean_name = stored.original_filename

                versions.append(
                    _EvidenceVersionRecord(
                        id=uuid4(),
                        evidence_id=ev_id,
                        version_number=1,
                        submission_type=sub_type,
                        entry_notes=payload.entry_notes.strip() if payload.entry_notes else None,
                        external_link=validated_link,
                        storage_key=stored_key,
                        original_filename=clean_name,
                        submitted_by=session.user.id,
                        submitted_at=now,
                    )
                )

            rec = _EvidenceItemRecord(
                id=ev_id,
                control_id=ctl.id,
                title=payload.title.strip(),
                description=payload.description.strip(),
                assessment_period=payload.assessment_period.strip(),
                requested_by=session.user.id,
                owner_id=assigned_owner.id,
                due_date=payload.due_date,
                expiry_date=payload.due_date + timedelta(days=60),
                status=initial_status,
                current_version=1 if has_artifact else 0,
                created_at=now,
                versions=versions,
            )

            audit_rec = _AuditRecord(
                id=uuid4(),
                actor_id=session.user.id,
                actor_name=session.user.full_name,
                actor_role=session.user.role,
                action="CASE_INTAKE_AUTO_ASSIGNED",
                target_type="evidence_item",
                target_id=ev_id,
                summary=f"Created {ev_id} for {ctl.id}; auto-assigned to {assigned_owner.full_name}.",
                created_at=now,
            )

            if db is not None:
                _ensure_db_user_row(db, session.user.id, users_by_id, session.user)
                _ensure_db_user_row(db, assigned_owner.id, users_by_id)
                db.add(
                    EvidenceItem(
                        id=rec.id,
                        control_id=rec.control_id,
                        title=rec.title,
                        description=rec.description,
                        assessment_period=rec.assessment_period,
                        requested_by=rec.requested_by,
                        owner_id=rec.owner_id,
                        due_date=rec.due_date,
                        expiry_date=rec.expiry_date,
                        status=rec.status,
                        current_version=rec.current_version,
                        created_at=rec.created_at,
                    )
                )
                db.flush()
                for v in versions:
                    db.add(
                        EvidenceVersion(
                            id=v.id,
                            evidence_id=v.evidence_id,
                            version_number=v.version_number,
                            submission_type=v.submission_type,
                            entry_notes=v.entry_notes,
                            external_link=v.external_link,
                            storage_key=v.storage_key,
                            original_filename=v.original_filename,
                            submitted_by=v.submitted_by,
                            submitted_at=v.submitted_at,
                        )
                    )
                db_ctl = db.get(Control, ctl.id)
                if db_ctl is not None:
                    db_ctl.evidence_status = initial_status
                _add_audit_log_db(db, audit_rec)
                db.commit()

            _grc_store.evidence[ev_id] = rec
            # NOTE: Updating evidence_status NEVER touches ctl.effectiveness_status
            ctl.evidence_status = initial_status

            admin_emails = [
                u.email for u in users_by_id.values() if u.role in PRIVILEGED_ROLES
            ]
            admin_notif = _NotificationRecord(
                id=uuid4(),
                trigger_type="NEW_CASE_ASSIGNED",
                recipients=admin_emails,
                subject=f"New Case {ev_id} Auto-Assigned to {assigned_owner.full_name} ({ctl.id})",
                summary=(
                    f"Submitted by {session.user.full_name}; domain={ctl.domain}; "
                    f"auto-assigned to {assigned_owner.full_name} due {payload.due_date.isoformat()}."
                ),
                related_entity_id=ev_id,
                created_at=now,
            )
            owner_notif = _NotificationRecord(
                id=uuid4(),
                trigger_type="TASK_DESIGNATED_TO_OWNER",
                recipients=[assigned_owner.email],
                subject=f"Task Designated: {ev_id} — {rec.title} (Due {payload.due_date.isoformat()})",
                summary=(
                    f"Control {ctl.id} ({ctl.nist_csf_code}) assigned to {assigned_owner.full_name}. "
                    "Pinned on User Dashboard."
                ),
                related_entity_id=ev_id,
                created_at=now + timedelta(milliseconds=1),
            )
            _grc_store.notifications.extend([admin_notif, owner_notif])
            _grc_store.audit_logs.append(audit_rec)
            serialized = _serialize_evidence(rec, _grc_store.controls, users_by_id, today)
        except Exception:
            if db is not None:
                db.rollback()
            raise
        finally:
            if db is not None:
                db.close()

    await dispatch_system_case_notification(
        session.user.id,
        admin_notif.recipients,
        admin_notif.subject,
        admin_notif.summary,
    )
    await dispatch_system_case_notification(
        session.user.id,
        owner_notif.recipients,
        owner_notif.subject,
        owner_notif.summary,
    )
    return serialized


async def override_evidence_owner(
    evidence_id: str,
    payload: OwnerOverrideRequest,
    session: SessionInfoResponse,
) -> EvidenceItemRead:
    """Allow Admin or Super-Admin to manually reassign an auto-assigned task owner."""
    if session.user.role not in PRIVILEGED_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only ADMIN or SUPER_ADMIN can override task owner assignments.",
        )

    users_by_id = _user_lookup()
    if payload.new_owner_id not in users_by_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target owner not found.")

    today = _today_wat()
    now = datetime.now(timezone.utc)
    new_owner = users_by_id[payload.new_owner_id]

    with _grc_store.lock:
        db = _open_grc_db_session()
        try:
            if db is not None:
                _ensure_db_seeded_and_hydrated_locked(db)
            rec = _grc_store.evidence.get(evidence_id)
            if rec is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evidence item not found.")

            old_owner_name = users_by_id[rec.owner_id].full_name if rec.owner_id in users_by_id else "Previous Owner"
            audit_rec = _AuditRecord(
                id=uuid4(),
                actor_id=session.user.id,
                actor_name=session.user.full_name,
                actor_role=session.user.role,
                action="ADMIN_OWNER_OVERRIDE",
                target_type="evidence_item",
                target_id=rec.id,
                summary=f"Reassigned {rec.id} from {old_owner_name} to {new_owner.full_name}: {payload.reason.strip()}",
                created_at=now,
            )
            if db is not None:
                _ensure_db_user_row(db, new_owner.id, users_by_id)
                _ensure_db_user_row(db, session.user.id, users_by_id, session.user)
                db_ev = db.get(EvidenceItem, rec.id)
                if db_ev is not None:
                    db_ev.owner_id = new_owner.id
                _add_audit_log_db(db, audit_rec)
                db.commit()

            rec.owner_id = new_owner.id
            owner_notif = _NotificationRecord(
                id=uuid4(),
                trigger_type="TASK_DESIGNATED_TO_OWNER",
                recipients=[new_owner.email],
                subject=f"Task Reassigned: {rec.id} — {rec.title} (Due {rec.due_date.isoformat()})",
                summary=f"Admin override by {session.user.full_name}: {payload.reason.strip()}",
                related_entity_id=rec.id,
                created_at=now,
            )
            _grc_store.notifications.append(owner_notif)
            _grc_store.audit_logs.append(audit_rec)
            serialized = _serialize_evidence(rec, _grc_store.controls, users_by_id, today)
        except Exception:
            if db is not None:
                db.rollback()
            raise
        finally:
            if db is not None:
                db.close()

    await dispatch_system_case_notification(
        session.user.id, owner_notif.recipients, owner_notif.subject, owner_notif.summary
    )
    return serialized


def submit_evidence_version(
    evidence_id: str,
    payload: EvidenceSubmissionCreate,
    session: SessionInfoResponse,
) -> EvidenceItemRead:
    """Append v(n+1) evidence artifact without modifying or deleting prior versions or comments."""
    if session.user.role == "READ_ONLY_AUDITOR":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Read-only auditors cannot submit evidence versions.",
        )
    if getattr(session.user, "requires_privacy_consent", False):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Please sign the Data Use & Privacy Agreement before uploading replacement evidence.",
        )

    validated_link: str | None = None
    if payload.external_link and payload.external_link.strip():
        validated_link = validate_https_evidence_url(payload.external_link)
    if not (
        (payload.entry_notes and payload.entry_notes.strip())
        or validated_link
        or (payload.original_filename and payload.original_filename.strip())
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Provide replacement notes, a file attachment, or an HTTPS link.",
        )

    users_by_id = _user_lookup()
    today = _today_wat()
    now = datetime.now(timezone.utc)

    with _grc_store.lock:
        db = _open_grc_db_session()
        try:
            if db is not None:
                _ensure_db_seeded_and_hydrated_locked(db)
            rec = _grc_store.evidence.get(evidence_id)
            if rec is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evidence item not found.")
            if session.user.role == "USER":
                if rec.requested_by != session.user.id:
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail="Standard users can only submit replacement proof on their own cases.",
                    )
                if rec.status == "Accepted":
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail="This case is already Accepted. Submit a new case if additional follow-up is required.",
                    )

            next_version = rec.current_version + 1
            stored_key: str | None = None
            clean_name: str | None = None
            if payload.original_filename and payload.original_filename.strip():
                stored = store_private_attachment(
                    category="evidence",
                    entity_id=rec.id,
                    original_filename=payload.original_filename,
                    content_base64=payload.attachment_content_base64,
                    content_type=payload.attachment_mime_type,
                )
                stored_key = stored.storage_key
                clean_name = stored.original_filename

            ver_rec = _EvidenceVersionRecord(
                id=uuid4(),
                evidence_id=rec.id,
                version_number=next_version,
                submission_type=payload.submission_type,
                entry_notes=payload.entry_notes.strip() if payload.entry_notes else None,
                external_link=validated_link,
                storage_key=stored_key,
                original_filename=clean_name,
                submitted_by=session.user.id,
                submitted_at=now,
            )
            new_expiry = today + timedelta(days=90) if (rec.expiry_date is not None and rec.expiry_date < today) else rec.expiry_date
            audit_rec = _AuditRecord(
                id=uuid4(),
                actor_id=session.user.id,
                actor_name=session.user.full_name,
                actor_role=session.user.role,
                action="EVIDENCE_VERSION_SUBMITTED",
                target_type="evidence_item",
                target_id=rec.id,
                summary=f"Submitted replacement v{next_version} for {rec.id}; prior versions retained.",
                created_at=now,
            )
            if db is not None:
                _ensure_db_user_row(db, session.user.id, users_by_id, session.user)
                db.add(
                    EvidenceVersion(
                        id=ver_rec.id,
                        evidence_id=ver_rec.evidence_id,
                        version_number=ver_rec.version_number,
                        submission_type=ver_rec.submission_type,
                        entry_notes=ver_rec.entry_notes,
                        external_link=ver_rec.external_link,
                        storage_key=ver_rec.storage_key,
                        original_filename=ver_rec.original_filename,
                        submitted_by=ver_rec.submitted_by,
                        submitted_at=ver_rec.submitted_at,
                    )
                )
                db_ev = db.get(EvidenceItem, rec.id)
                if db_ev is not None:
                    db_ev.current_version = next_version
                    db_ev.status = "Submitted"
                    db_ev.expiry_date = new_expiry
                db_ctl = db.get(Control, rec.control_id)
                if db_ctl is not None:
                    db_ctl.evidence_status = "Submitted"
                _add_audit_log_db(db, audit_rec)
                db.commit()

            rec.versions.append(ver_rec)
            rec.current_version = next_version
            rec.status = "Submitted"
            rec.expiry_date = new_expiry

            ctl = _grc_store.controls[rec.control_id]
            ctl.evidence_status = "Submitted"
            # Invariant: uploading replacement evidence NEVER alters ctl.effectiveness_status

            _grc_store.audit_logs.append(audit_rec)
            return _serialize_evidence(rec, _grc_store.controls, users_by_id, today)
        except Exception:
            if db is not None:
                db.rollback()
            raise
        finally:
            if db is not None:
                db.close()


async def review_evidence_item(
    evidence_id: str,
    payload: EvidenceReviewDecisionRequest,
    session: SessionInfoResponse,
) -> EvidenceItemRead:
    """Review evidence submission (SoD enforced; never auto-marks control Effective)."""
    if session.user.role in ("READ_ONLY_AUDITOR", "USER"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only authorized GRC reviewers and administrators can approve or reject evidence.",
        )

    users_by_id = _user_lookup()
    today = _today_wat()
    now = datetime.now(timezone.utc)
    rejection_notif: _NotificationRecord | None = None

    with _grc_store.lock:
        db = _open_grc_db_session()
        try:
            if db is not None:
                _ensure_db_seeded_and_hydrated_locked(db)
            rec = _grc_store.evidence.get(evidence_id)
            if rec is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evidence item not found.")

            # Strict Segregation of Duties guard (even for ADMIN / SUPER_ADMIN)
            enforce_segregation_of_duties(session.user.id, rec.owner_id, "review_evidence")

            if not rec.versions:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Cannot review an evidence item with zero submitted versions.",
                )

            latest_version = max(rec.versions, key=lambda v: v.version_number)
            cleaned_comment = payload.reviewer_comment.strip() if payload.reviewer_comment else None
            audit_rec = _AuditRecord(
                id=uuid4(),
                actor_id=session.user.id,
                actor_name=session.user.full_name,
                actor_role=session.user.role,
                action=f"EVIDENCE_{payload.status.upper().replace(' ', '_')}",
                target_type="evidence_item",
                target_id=rec.id,
                summary=f"Marked {rec.id} v{latest_version.version_number} as {payload.status}.",
                created_at=now,
            )

            if db is not None:
                _ensure_db_user_row(db, session.user.id, users_by_id, session.user)
                db_ev = db.get(EvidenceItem, rec.id)
                if db_ev is not None:
                    db_ev.status = payload.status
                db_ctl = db.get(Control, rec.control_id)
                if db_ctl is not None:
                    db_ctl.evidence_status = payload.status
                db_ver = db.get(EvidenceVersion, latest_version.id)
                if db_ver is not None and payload.status in ("Accepted", "Rejected"):
                    db_ver.review_decision = payload.status
                    db_ver.reviewer_id = session.user.id
                    db_ver.reviewer_comment = cleaned_comment
                    db_ver.reviewed_at = now
                _add_audit_log_db(db, audit_rec)
                db.commit()

            rec.status = payload.status
            ctl = _grc_store.controls[rec.control_id]
            ctl.evidence_status = payload.status
            # CRITICAL INVARIANT: Accepting evidence NEVER sets ctl.effectiveness_status = "Effective"

            if payload.status in ("Accepted", "Rejected"):
                latest_version.review_decision = payload.status
                latest_version.reviewer_id = session.user.id
                latest_version.reviewer_comment = cleaned_comment
                latest_version.reviewed_at = now

            if payload.status == "Rejected":
                owner = users_by_id.get(rec.owner_id)
                if owner:
                    rejection_notif = _NotificationRecord(
                        id=uuid4(),
                        trigger_type="EVIDENCE_REJECTED",
                        recipients=[owner.email],
                        subject=f"{rec.id} v{latest_version.version_number} Rejected — Replacement Required",
                        summary=f"Reason: {latest_version.reviewer_comment}",
                        related_entity_id=rec.id,
                        created_at=now,
                    )
                    _grc_store.notifications.append(rejection_notif)

            _grc_store.audit_logs.append(audit_rec)
            serialized = _serialize_evidence(rec, _grc_store.controls, users_by_id, today)
        except Exception:
            if db is not None:
                db.rollback()
            raise
        finally:
            if db is not None:
                db.close()

    if rejection_notif is not None:
        await dispatch_system_case_notification(
            session.user.id,
            rejection_notif.recipients,
            rejection_notif.subject,
            rejection_notif.summary,
        )
    return serialized


def list_control_tests() -> list[ControlTestRead]:
    with _grc_store.lock:
        _refresh_store_from_db_locked()
        users_by_id = _user_lookup()
        return [
            _serialize_test(t, _grc_store.controls, users_by_id)
            for t in sorted(_grc_store.tests.values(), key=lambda x: x.tested_at, reverse=True)
        ]


async def execute_control_test(
    payload: ControlTestExecuteRequest,
    session: SessionInfoResponse,
) -> tuple[ControlTestRead, FindingRead | None]:
    """Execute independent effectiveness test (SoD guarded) and optionally raise CAPA finding."""
    if session.user.role == "READ_ONLY_AUDITOR":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Read-only auditors cannot record effectiveness test conclusions.",
        )

    users_by_id = _user_lookup()
    today = _today_wat()
    now = datetime.now(timezone.utc)
    pending_notifs: list[_NotificationRecord] = []
    created_finding: FindingRead | None = None

    with _grc_store.lock:
        db = _open_grc_db_session()
        try:
            if db is not None:
                _ensure_db_seeded_and_hydrated_locked(db)
            ctl = _grc_store.controls.get(payload.control_id)
            if ctl is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Control not found.")

            enforce_segregation_of_duties(session.user.id, ctl.owner_id, "test_control_effectiveness")

            if payload.evidence_id and payload.evidence_id not in _grc_store.evidence:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Referenced evidence item not found.")

            tid = f"TST-{len(_grc_store.tests) + 1:02d}"
            test_rec = _ControlTestRecord(
                id=tid,
                control_id=ctl.id,
                evidence_id=payload.evidence_id,
                tested_by=session.user.id,
                test_procedure=payload.test_procedure.strip(),
                sample_examined=payload.sample_examined.strip(),
                expected_result=payload.expected_result.strip(),
                actual_result=payload.actual_result.strip(),
                conclusion=payload.conclusion,
                tested_at=now,
            )
            audit_rec = _AuditRecord(
                id=uuid4(),
                actor_id=session.user.id,
                actor_name=session.user.full_name,
                actor_role=session.user.role,
                action="CONTROL_EFFECTIVENESS_TESTED",
                target_type="control",
                target_id=ctl.id,
                summary=f"Recorded {tid} for {ctl.id} with conclusion '{payload.conclusion}'.",
                created_at=now,
            )
            fnd_rec: _FindingRecord | None = None
            if payload.conclusion == "Ineffective" and payload.auto_create_finding:
                fid = f"FND-{len(_grc_store.findings) + 1:02d}"
                due_d = payload.finding_due_date or (today + timedelta(days=14))
                fnd_rec = _FindingRecord(
                    id=fid,
                    control_id=ctl.id,
                    control_test_id=tid,
                    title=(payload.finding_title or f"Failed Effectiveness Test {tid} on {ctl.id}").strip(),
                    severity=payload.finding_severity,
                    raised_by=session.user.id,
                    owner_id=ctl.owner_id,
                    corrective_action_plan=(
                        payload.finding_corrective_action
                        or f"Remediate control gap identified in {tid}: {payload.actual_result.strip()}"
                    ),
                    recommendations="Provide remediation evidence and trigger follow-up effectiveness test.",
                    due_date=due_d,
                    status="Open",
                    created_at=now,
                )

            if db is not None:
                _ensure_db_user_row(db, session.user.id, users_by_id, session.user)
                _ensure_db_user_row(db, ctl.owner_id, users_by_id)
                db.add(
                    ControlTest(
                        id=test_rec.id,
                        control_id=test_rec.control_id,
                        evidence_id=test_rec.evidence_id,
                        tested_by=test_rec.tested_by,
                        test_procedure=test_rec.test_procedure,
                        sample_examined=test_rec.sample_examined,
                        expected_result=test_rec.expected_result,
                        actual_result=test_rec.actual_result,
                        conclusion=test_rec.conclusion,
                        tested_at=test_rec.tested_at,
                    )
                )
                db_ctl = db.get(Control, ctl.id)
                if db_ctl is not None:
                    db_ctl.effectiveness_status = payload.conclusion
                db.flush()
                if fnd_rec is not None:
                    db.add(
                        Finding(
                            id=fnd_rec.id,
                            control_id=fnd_rec.control_id,
                            control_test_id=fnd_rec.control_test_id,
                            title=fnd_rec.title,
                            severity=fnd_rec.severity,
                            raised_by=fnd_rec.raised_by,
                            owner_id=fnd_rec.owner_id,
                            corrective_action_plan=fnd_rec.corrective_action_plan,
                            recommendations=fnd_rec.recommendations,
                            due_date=fnd_rec.due_date,
                            status=fnd_rec.status,
                            created_at=fnd_rec.created_at,
                        )
                    )
                _add_audit_log_db(db, audit_rec)
                db.commit()

            _grc_store.tests[tid] = test_rec
            ctl.effectiveness_status = payload.conclusion
            _grc_store.audit_logs.append(audit_rec)

            if fnd_rec is not None:
                _grc_store.findings[fnd_rec.id] = fnd_rec
                created_finding = _serialize_finding(fnd_rec, _grc_store.controls, users_by_id, today)
                owner = users_by_id.get(ctl.owner_id)
                admin_emails = [u.email for u in users_by_id.values() if u.role in PRIVILEGED_ROLES]
                pending_notifs.append(
                    _NotificationRecord(
                        id=uuid4(),
                        trigger_type="NEW_CASE_ASSIGNED",
                        recipients=admin_emails,
                        subject=f"New CAPA Finding {fnd_rec.id} Raised from {tid} ({ctl.id})",
                        summary=f"Assigned to {owner.full_name if owner else 'Owner'}; severity={fnd_rec.severity}.",
                        related_entity_id=fnd_rec.id,
                        created_at=now,
                    )
                )
                if owner:
                    pending_notifs.append(
                        _NotificationRecord(
                            id=uuid4(),
                            trigger_type="TASK_DESIGNATED_TO_OWNER",
                            recipients=[owner.email],
                            subject=f"CAPA Assigned: {fnd_rec.id} — {fnd_rec.title} (Due {fnd_rec.due_date.isoformat()})",
                            summary=fnd_rec.corrective_action_plan,
                            related_entity_id=fnd_rec.id,
                            created_at=now + timedelta(milliseconds=1),
                        )
                    )
                _grc_store.notifications.extend(pending_notifs)

            serialized_test = _serialize_test(test_rec, _grc_store.controls, users_by_id)
        except Exception:
            if db is not None:
                db.rollback()
            raise
        finally:
            if db is not None:
                db.close()

    for notif in pending_notifs:
        await dispatch_system_case_notification(
            session.user.id, notif.recipients, notif.subject, notif.summary
        )
    return serialized_test, created_finding


def list_findings(
    status_filter: str | None = None,
    owner_id: UUID | None = None,
) -> list[FindingRead]:
    today = _today_wat()
    with _grc_store.lock:
        _refresh_store_from_db_locked()
        users_by_id = _user_lookup()
        rows = [
            _serialize_finding(f, _grc_store.controls, users_by_id, today)
            for f in sorted(_grc_store.findings.values(), key=lambda x: x.created_at, reverse=True)
        ]
    return [
        f
        for f in rows
        if (not status_filter or f.status == status_filter)
        and (owner_id is None or f.owner_id == owner_id)
    ]


async def create_finding(
    payload: FindingCreateRequest,
    session: SessionInfoResponse,
) -> FindingRead:
    if session.user.role == "READ_ONLY_AUDITOR":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Read-only auditors cannot raise findings.",
        )

    users_by_id = _user_lookup()
    today = _today_wat()
    now = datetime.now(timezone.utc)
    pending_notifs: list[_NotificationRecord] = []

    with _grc_store.lock:
        db = _open_grc_db_session()
        try:
            if db is not None:
                _ensure_db_seeded_and_hydrated_locked(db)
            ctl = _grc_store.controls.get(payload.control_id)
            if ctl is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Control not found.")

            assigned_owner = _auto_assign_owner_locked(
                domain=ctl.domain,
                fallback_owner_id=ctl.owner_id,
                users_by_id=users_by_id,
                preferred_owner_id=payload.owner_id,
            )

            fid = f"FND-{len(_grc_store.findings) + 1:02d}"
            rec = _FindingRecord(
                id=fid,
                control_id=ctl.id,
                control_test_id=payload.control_test_id,
                title=payload.title.strip(),
                severity=payload.severity,
                raised_by=session.user.id,
                owner_id=assigned_owner.id,
                corrective_action_plan=payload.corrective_action_plan.strip(),
                recommendations=payload.recommendations.strip() if payload.recommendations else None,
                due_date=payload.due_date,
                status="Open",
                created_at=now,
            )
            audit_rec = _AuditRecord(
                id=uuid4(),
                actor_id=session.user.id,
                actor_name=session.user.full_name,
                actor_role=session.user.role,
                action="FINDING_CREATED",
                target_type="finding",
                target_id=fid,
                summary=f"Created finding {fid} for {ctl.id}; assigned to {assigned_owner.full_name}.",
                created_at=now,
            )

            if db is not None:
                _ensure_db_user_row(db, session.user.id, users_by_id, session.user)
                _ensure_db_user_row(db, assigned_owner.id, users_by_id)
                db.add(
                    Finding(
                        id=rec.id,
                        control_id=rec.control_id,
                        control_test_id=rec.control_test_id,
                        title=rec.title,
                        severity=rec.severity,
                        raised_by=rec.raised_by,
                        owner_id=rec.owner_id,
                        corrective_action_plan=rec.corrective_action_plan,
                        recommendations=rec.recommendations,
                        due_date=rec.due_date,
                        status=rec.status,
                        created_at=rec.created_at,
                    )
                )
                _add_audit_log_db(db, audit_rec)
                db.commit()

            _grc_store.findings[fid] = rec
            admin_emails = [u.email for u in users_by_id.values() if u.role in PRIVILEGED_ROLES]
            pending_notifs.append(
                _NotificationRecord(
                    id=uuid4(),
                    trigger_type="NEW_CASE_ASSIGNED",
                    recipients=admin_emails,
                    subject=f"New Finding {fid} Assigned to {assigned_owner.full_name} ({ctl.id})",
                    summary=f"Raised by {session.user.full_name}; severity={rec.severity}; due {rec.due_date.isoformat()}.",
                    related_entity_id=fid,
                    created_at=now,
                )
            )
            pending_notifs.append(
                _NotificationRecord(
                    id=uuid4(),
                    trigger_type="TASK_DESIGNATED_TO_OWNER",
                    recipients=[assigned_owner.email],
                    subject=f"CAPA Designated: {fid} — {rec.title} (Due {rec.due_date.isoformat()})",
                    summary=rec.corrective_action_plan,
                    related_entity_id=fid,
                    created_at=now + timedelta(milliseconds=1),
                )
            )
            _grc_store.notifications.extend(pending_notifs)
            _grc_store.audit_logs.append(audit_rec)
            serialized = _serialize_finding(rec, _grc_store.controls, users_by_id, today)
        except Exception:
            if db is not None:
                db.rollback()
            raise
        finally:
            if db is not None:
                db.close()

    for notif in pending_notifs:
        await dispatch_system_case_notification(
            session.user.id, notif.recipients, notif.subject, notif.summary
        )
    return serialized


def submit_finding_remediation(
    finding_id: str,
    payload: FindingRemediateRequest,
    session: SessionInfoResponse,
) -> FindingRead:
    if session.user.role == "READ_ONLY_AUDITOR":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Read-only auditors cannot submit CAPA remediations.",
        )

    validated_link: str | None = None
    if payload.remediation_link and payload.remediation_link.strip():
        validated_link = validate_https_evidence_url(payload.remediation_link)

    users_by_id = _user_lookup()
    today = _today_wat()
    now = datetime.now(timezone.utc)

    with _grc_store.lock:
        db = _open_grc_db_session()
        try:
            if db is not None:
                _ensure_db_seeded_and_hydrated_locked(db)
            rec = _grc_store.findings.get(finding_id)
            if rec is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Finding not found.")

            stored_key = rec.remediation_storage_key
            if payload.remediation_filename and payload.remediation_filename.strip():
                stored = store_private_attachment(
                    category="capa",
                    entity_id=rec.id,
                    original_filename=payload.remediation_filename,
                    content_base64=payload.attachment_content_base64,
                    content_type=payload.attachment_mime_type,
                )
                stored_key = stored.storage_key

            cleaned_notes = payload.remediation_notes.strip()
            audit_rec = _AuditRecord(
                id=uuid4(),
                actor_id=session.user.id,
                actor_name=session.user.full_name,
                actor_role=session.user.role,
                action="FINDING_REMEDIATION_SUBMITTED",
                target_type="finding",
                target_id=rec.id,
                summary=f"Submitted remediation proof for {rec.id}; awaiting independent SoD verification.",
                created_at=now,
            )

            if db is not None:
                _ensure_db_user_row(db, session.user.id, users_by_id, session.user)
                db_fnd = db.get(Finding, rec.id)
                if db_fnd is not None:
                    db_fnd.remediation_notes = cleaned_notes
                    db_fnd.remediation_link = validated_link
                    db_fnd.remediation_storage_key = stored_key
                    db_fnd.status = "Remediation Submitted"
                _add_audit_log_db(db, audit_rec)
                db.commit()

            rec.remediation_notes = cleaned_notes
            rec.remediation_link = validated_link
            rec.remediation_storage_key = stored_key
            rec.status = "Remediation Submitted"
            _grc_store.audit_logs.append(audit_rec)
            return _serialize_finding(rec, _grc_store.controls, users_by_id, today)
        except Exception:
            if db is not None:
                db.rollback()
            raise
        finally:
            if db is not None:
                db.close()


async def verify_and_close_finding(
    finding_id: str,
    payload: FindingVerifyRequest,
    session: SessionInfoResponse,
) -> FindingRead:
    """Verify & close finding (SoD guarded) and email original submitter with verified solution."""
    if session.user.role == "READ_ONLY_AUDITOR":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Read-only auditors cannot verify or close findings.",
        )

    users_by_id = _user_lookup()
    today = _today_wat()
    now = datetime.now(timezone.utc)

    with _grc_store.lock:
        db = _open_grc_db_session()
        try:
            if db is not None:
                _ensure_db_seeded_and_hydrated_locked(db)
            rec = _grc_store.findings.get(finding_id)
            if rec is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Finding not found.")

            enforce_segregation_of_duties(session.user.id, rec.owner_id, "verify_and_close_finding")

            updated_notes = rec.remediation_notes
            if payload.verification_summary.strip():
                updated_notes = (
                    f"{rec.remediation_notes + ' | ' if rec.remediation_notes else ''}"
                    f"Verified Solution: {payload.verification_summary.strip()}"
                )

            submitter = users_by_id.get(rec.raised_by)
            submitter_email = submitter.email if submitter else "submitter@paybridge.ng"
            audit_rec = _AuditRecord(
                id=uuid4(),
                actor_id=session.user.id,
                actor_name=session.user.full_name,
                actor_role=session.user.role,
                action="FINDING_VERIFIED_CLOSED",
                target_type="finding",
                target_id=rec.id,
                summary=f"Verified closure of {rec.id} and notified original submitter ({submitter_email}).",
                created_at=now,
            )

            if db is not None:
                _ensure_db_user_row(db, session.user.id, users_by_id, session.user)
                db_fnd = db.get(Finding, rec.id)
                if db_fnd is not None:
                    db_fnd.status = "Closed"
                    db_fnd.verified_by = session.user.id
                    db_fnd.closed_at = now
                    db_fnd.remediation_notes = updated_notes
                _add_audit_log_db(db, audit_rec)
                db.commit()

            rec.status = "Closed"
            rec.verified_by = session.user.id
            rec.closed_at = now
            rec.remediation_notes = updated_notes

            completion_notif = _NotificationRecord(
                id=uuid4(),
                trigger_type="CASE_COMPLETED_WITH_SOLUTION",
                recipients=[submitter_email],
                subject=f"Case Completed: {rec.id} ({rec.control_id}) Verified Closed with Solution",
                summary=(
                    f"Verified by {session.user.full_name}. Completed solution: "
                    f"{payload.verification_summary.strip()}"
                ),
                related_entity_id=rec.id,
                created_at=now,
            )
            _grc_store.notifications.append(completion_notif)
            _grc_store.audit_logs.append(audit_rec)
            serialized = _serialize_finding(rec, _grc_store.controls, users_by_id, today)
        except Exception:
            if db is not None:
                db.rollback()
            raise
        finally:
            if db is not None:
                db.close()

    await dispatch_system_case_notification(
        session.user.id,
        completion_notif.recipients,
        completion_notif.subject,
        completion_notif.summary,
    )
    return serialized


async def reopen_finding(
    finding_id: str,
    payload: FindingReopenRequest,
    session: SessionInfoResponse,
) -> FindingRead:
    """Reopen inadequately remediated finding (SoD guarded) with mandatory reopen_reason."""
    if session.user.role == "READ_ONLY_AUDITOR":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Read-only auditors cannot reopen findings.",
        )

    users_by_id = _user_lookup()
    today = _today_wat()
    now = datetime.now(timezone.utc)

    with _grc_store.lock:
        db = _open_grc_db_session()
        try:
            if db is not None:
                _ensure_db_seeded_and_hydrated_locked(db)
            rec = _grc_store.findings.get(finding_id)
            if rec is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Finding not found.")

            enforce_segregation_of_duties(session.user.id, rec.owner_id, "reopen_finding")
            reason_clean = payload.reopen_reason.strip()
            audit_rec = _AuditRecord(
                id=uuid4(),
                actor_id=session.user.id,
                actor_name=session.user.full_name,
                actor_role=session.user.role,
                action="FINDING_REOPENED",
                target_type="finding",
                target_id=rec.id,
                summary=f"Reopened {rec.id}: {reason_clean}",
                created_at=now,
            )

            if db is not None:
                _ensure_db_user_row(db, session.user.id, users_by_id, session.user)
                db_fnd = db.get(Finding, rec.id)
                if db_fnd is not None:
                    db_fnd.status = "Reopened"
                    db_fnd.reopen_reason = reason_clean
                    db_fnd.closed_at = None
                    db_fnd.verified_by = None
                _add_audit_log_db(db, audit_rec)
                db.commit()

            rec.status = "Reopened"
            rec.reopen_reason = reason_clean
            rec.closed_at = None
            rec.verified_by = None

            owner = users_by_id.get(rec.owner_id)
            reopen_notif = _NotificationRecord(
                id=uuid4(),
                trigger_type="FINDING_REOPENED",
                recipients=[owner.email] if owner else [],
                subject=f"{rec.id} Reopened — Additional CAPA Remediation Required",
                summary=f"Reopen reason: {rec.reopen_reason}",
                related_entity_id=rec.id,
                created_at=now,
            )
            if reopen_notif.recipients:
                _grc_store.notifications.append(reopen_notif)

            _grc_store.audit_logs.append(audit_rec)
            serialized = _serialize_finding(rec, _grc_store.controls, users_by_id, today)
        except Exception:
            if db is not None:
                db.rollback()
            raise
        finally:
            if db is not None:
                db.close()

    if reopen_notif.recipients:
        await dispatch_system_case_notification(
            session.user.id,
            reopen_notif.recipients,
            reopen_notif.subject,
            reopen_notif.summary,
        )
    return serialized


def list_notifications(
    session: SessionInfoResponse | None = None,
    limit: int = 40,
) -> list[NotificationEventRead]:
    """List automated notification dispatch log with role-scoped visibility & PII redaction."""
    bounded_limit = max(1, min(limit, 100))
    caller_emails: set[str] = set()
    is_oversight_role = True
    is_standard_user = False

    if session is not None:
        is_oversight_role = session.user.role in (
            "ADMIN",
            "SUPER_ADMIN",
            "READ_ONLY_AUDITOR",
            "EVIDENCE_REVIEWER",
        )
        is_standard_user = session.user.role == "USER"
        if not is_oversight_role:
            caller_emails.add(session.user.email.strip().lower())
            try:
                from app.services.message_service import get_user_alias_emails

                for alias_email in get_user_alias_emails(session.user.id):
                    caller_emails.add(alias_email.strip().lower())
            except Exception:
                pass  # Failsafe: stick strictly to caller's primary email

    with _grc_store.lock:
        ordered = sorted(_grc_store.notifications, key=lambda x: x.created_at, reverse=True)
        results: list[NotificationEventRead] = []
        for n in ordered:
            lowered_recips = {r.strip().lower() for r in n.recipients}
            if not is_oversight_role and not (lowered_recips & caller_emails):
                continue
            safe_recipients = (
                [session.user.email]
                if (is_standard_user and session is not None)
                else list(n.recipients)
            )
            results.append(
                NotificationEventRead(
                    id=n.id,
                    trigger_type=n.trigger_type,
                    recipients=safe_recipients,
                    subject=n.subject,
                    summary=n.summary,
                    related_entity_id=n.related_entity_id,
                    created_at=n.created_at,
                )
            )
            if len(results) >= bounded_limit:
                break
        return results


NON_CERTIFICATION_DISCLAIMER = (
    "GRC208 Compliance Assurance Disclaimer: RemediateHQ supports structured control evidence "
    "management, independent effectiveness testing, and audit readiness using a fictitious Nigerian "
    "FinTech dataset (PayBridge NG) mapped to NIST CSF 2.0. This report does not constitute formal "
    "regulatory certification or automatic compliance attestation."
)


def update_control(
    control_id: str,
    payload: ControlUpdateRequest,
    session: SessionInfoResponse,
) -> ControlDetail:
    """Allow ADMIN / SUPER_ADMIN to edit control metadata without altering effectiveness."""
    if session.user.role not in PRIVILEGED_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only ADMIN or SUPER_ADMIN can edit security control metadata.",
        )

    users_by_id = _user_lookup()
    if payload.owner_id not in users_by_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assigned owner not found.")

    now = datetime.now(timezone.utc)
    with _grc_store.lock:
        db = _open_grc_db_session()
        try:
            if db is not None:
                _ensure_db_seeded_and_hydrated_locked(db)
            rec = _grc_store.controls.get(control_id)
            if rec is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Control not found.")

            cleaned_title = payload.title.strip()
            cleaned_obj = payload.objective.strip()
            cleaned_freq = payload.review_frequency.strip()
            cleaned_reg = payload.regulatory_reference.strip()
            cleaned_nist = payload.nist_csf_code.strip().upper()
            cleaned_mapping = payload.nist_mapping_explanation.strip()

            audit_rec = _AuditRecord(
                id=uuid4(),
                actor_id=session.user.id,
                actor_name=session.user.full_name,
                actor_role=session.user.role,
                action="CONTROL_UPDATED",
                target_type="control",
                target_id=rec.id,
                summary=(
                    f"Updated {rec.id} ({cleaned_nist}) metadata; assigned owner "
                    f"{users_by_id[payload.owner_id].full_name}."
                ),
                created_at=now,
            )

            if db is not None:
                _ensure_db_user_row(db, payload.owner_id, users_by_id)
                _ensure_db_user_row(db, session.user.id, users_by_id, session.user)
                db_ctl = db.get(Control, rec.id)
                if db_ctl is not None:
                    db_ctl.title = cleaned_title
                    db_ctl.domain = payload.domain
                    db_ctl.objective = cleaned_obj
                    db_ctl.owner_id = payload.owner_id
                    db_ctl.review_frequency = cleaned_freq
                    db_ctl.regulatory_reference = cleaned_reg
                    db_ctl.nist_csf_code = cleaned_nist
                    db_ctl.nist_mapping_explanation = cleaned_mapping
                _add_audit_log_db(db, audit_rec)
                db.commit()

            rec.title = cleaned_title
            rec.domain = payload.domain
            rec.objective = cleaned_obj
            rec.owner_id = payload.owner_id
            rec.review_frequency = cleaned_freq
            rec.regulatory_reference = cleaned_reg
            rec.nist_csf_code = cleaned_nist
            rec.nist_mapping_explanation = cleaned_mapping
            _grc_store.audit_logs.append(audit_rec)
            return _serialize_control(rec, users_by_id)
        except Exception:
            if db is not None:
                db.rollback()
            raise
        finally:
            if db is not None:
                db.close()


def record_external_audit_event(
    session: SessionInfoResponse,
    action: str,
    target_type: str,
    target_id: str,
    summary: str,
) -> None:
    """Append an immutable audit log entry for Admin / Super-Admin governance actions."""
    audit_rec = _AuditRecord(
        id=uuid4(),
        actor_id=session.user.id,
        actor_name=session.user.full_name,
        actor_role=session.user.role,
        action=action,
        target_type=target_type,
        target_id=target_id,
        summary=summary,
        created_at=datetime.now(timezone.utc),
    )
    with _grc_store.lock:
        db = _open_grc_db_session()
        try:
            if db is not None:
                _ensure_db_seeded_and_hydrated_locked(db)
                _ensure_db_user_row(db, session.user.id, _user_lookup(), session.user)
                _add_audit_log_db(db, audit_rec)
                db.commit()
            _grc_store.audit_logs.append(audit_rec)
        except Exception:
            if db is not None:
                db.rollback()
            raise
        finally:
            if db is not None:
                db.close()


def list_audit_logs(
    action_filter: str | None = None,
    target_type: str | None = None,
) -> list[AuditLogRead]:
    """Return immutable read-only audit trail ordered newest-first."""
    with _grc_store.lock:
        _refresh_store_from_db_locked()
        rows = [
            AuditLogRead(
                id=a.id,
                actor_id=a.actor_id,
                actor_name=a.actor_name,
                actor_role=a.actor_role,
                action=a.action,
                target_type=a.target_type,
                target_id=a.target_id,
                summary=a.summary,
                created_at=a.created_at,
            )
            for a in sorted(_grc_store.audit_logs, key=lambda item: item.created_at, reverse=True)
        ]
    return [
        r
        for r in rows
        if (not action_filter or r.action == action_filter)
        and (not target_type or r.target_type == target_type)
    ]


def authorize_attachment_download(
    evidence_id: str,
    version_number: int,
    session: SessionInfoResponse,
) -> AttachmentDownloadResponse:
    """Authorize attachment access for Reviewers/Auditors/Admins/Assigned Owner; log 403 otherwise."""
    now = datetime.now(timezone.utc)

    with _grc_store.lock:
        db = _open_grc_db_session()
        try:
            if db is not None:
                _ensure_db_seeded_and_hydrated_locked(db)
            ev = _grc_store.evidence.get(evidence_id)
            if ev is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evidence item not found.")

            version = next(
                (v for v in ev.versions if v.version_number == version_number),
                None,
            )
            if version is None or not version.storage_key:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Protected attachment version not found.",
                )

            users_by_id = _user_lookup()
            is_authorized = (
                session.user.role in ("EVIDENCE_REVIEWER", "READ_ONLY_AUDITOR", "ADMIN", "SUPER_ADMIN")
                or session.user.id == ev.owner_id
                or session.user.id == ev.requested_by
                or session.user.id == version.submitted_by
            )

            if not is_authorized:
                denied_rec = _AuditRecord(
                    id=uuid4(),
                    actor_id=session.user.id,
                    actor_name=session.user.full_name,
                    actor_role=session.user.role,
                    action="ATTACHMENT_ACCESS_DENIED",
                    target_type="evidence_version",
                    target_id=f"{ev.id}-v{version.version_number}",
                    summary=(
                        f"Blocked unauthorized download of {ev.id} v{version.version_number} "
                        f"({version.original_filename}) by {session.user.email} ({session.user.role})."
                    ),
                    created_at=now,
                )
                if db is not None:
                    _ensure_db_user_row(db, session.user.id, users_by_id, session.user)
                    _add_audit_log_db(db, denied_rec)
                    db.commit()
                _grc_store.audit_logs.append(denied_rec)
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Forbidden: Unauthorized attachment access blocked and logged (ATTACHMENT_ACCESS_DENIED).",
                )

            allowed_rec = _AuditRecord(
                id=uuid4(),
                actor_id=session.user.id,
                actor_name=session.user.full_name,
                actor_role=session.user.role,
                action="ATTACHMENT_DOWNLOAD_AUTHORIZED",
                target_type="evidence_version",
                target_id=f"{ev.id}-v{version.version_number}",
                summary=f"Issued short-lived signed download URL for {ev.id} v{version.version_number}.",
                created_at=now,
            )
            if db is not None:
                _ensure_db_user_row(db, session.user.id, users_by_id, session.user)
                _add_audit_log_db(db, allowed_rec)
                db.commit()
            _grc_store.audit_logs.append(allowed_rec)

            signed_url, ttl = build_signed_download_url(
                storage_key=version.storage_key,
                evidence_id=ev.id,
                version_number=version.version_number,
                actor_id=session.user.id,
            )
            return AttachmentDownloadResponse(
                evidence_id=ev.id,
                version_number=version.version_number,
                original_filename=version.original_filename or f"{ev.id}_v{version.version_number}.pdf",
                storage_key=version.storage_key,
                signed_download_url=signed_url,
                expires_in_seconds=ttl,
                authorized_role=session.user.role,
                sha256_digest=get_stored_attachment_digest(version.storage_key),
            )
        except Exception:
            if db is not None:
                db.rollback()
            raise
        finally:
            if db is not None:
                db.close()


def download_protected_attachment_bytes(
    evidence_id: str,
    version_number: int,
    session: SessionInfoResponse,
) -> tuple[bytes, str, str]:
    """Verify attachment authorization and read validated private bytes + MIME type."""
    auth_meta = authorize_attachment_download(evidence_id, version_number, session)
    with _grc_store.lock:
        ev = _grc_store.evidence.get(evidence_id)
        fallback_title = ev.title if ev else evidence_id
    data, media_type, _ = read_private_attachment(
        auth_meta.storage_key,
        original_filename=auth_meta.original_filename,
        fallback_title=fallback_title,
    )
    return data, media_type, auth_meta.original_filename


def _sanitize_csv_cell(value: object) -> str:
    """Neutralize CWE-1236 spreadsheet formula injection triggers (=, +, -, @, tab, CR)."""
    text = "" if value is None else str(value)
    if text and text[0] in ("=", "+", "-", "@", "\t", "\r"):
        return f"'{text}"
    return text


def _pdf_escape(text: str) -> str:
    ascii_safe = text.encode("latin-1", "replace").decode("latin-1")
    return ascii_safe.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def _build_simple_pdf(lines: list[str]) -> bytes:
    """Build a valid multi-page PDF 1.4 byte stream using standard Helvetica Type1 font."""
    lines_per_page = 46
    pages_lines = [
        lines[i : i + lines_per_page] for i in range(0, max(1, len(lines)), lines_per_page)
    ]

    objects: list[bytes] = []
    # 1: Catalog, 2: Pages, 3: Font
    page_obj_ids = [4 + idx * 2 for idx in range(len(pages_lines))]
    kids_ref = " ".join(f"{pid} 0 R" for pid in page_obj_ids)

    objects.append(b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n")
    objects.append(f"2 0 obj\n<< /Type /Pages /Kids [{kids_ref}] /Count {len(page_obj_ids)} >>\nendobj\n".encode("latin-1"))
    objects.append(b"3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n")

    for idx, page_lines in enumerate(pages_lines):
        page_id = 4 + idx * 2
        content_id = page_id + 1

        stream_cmds = ["BT", "/F1 9 Tf", "40 760 Td", "14 TL"]
        for line_idx, raw_line in enumerate(page_lines):
            clipped = raw_line[:108]
            escaped = _pdf_escape(clipped)
            if line_idx == 0:
                stream_cmds.append(f"({escaped}) Tj")
            else:
                stream_cmds.append(f"T* ({escaped}) Tj")
        stream_cmds.append("ET")
        stream_bytes = "\n".join(stream_cmds).encode("latin-1")

        objects.append(
            (
                f"{page_id} 0 obj\n"
                f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
                f"/Resources << /Font << /F1 3 0 R >> >> /Contents {content_id} 0 R >>\n"
                f"endobj\n"
            ).encode("latin-1")
        )
        objects.append(
            f"{content_id} 0 obj\n<< /Length {len(stream_bytes)} >>\nstream\n".encode("latin-1")
            + stream_bytes
            + b"\nendstream\nendobj\n"
        )

    out = io.BytesIO()
    out.write(b"%PDF-1.4\n")
    offsets: list[int] = [0]
    for obj in objects:
        offsets.append(out.tell())
        out.write(obj)

    xref_pos = out.tell()
    out.write(f"xref\n0 {len(objects) + 1}\n".encode("latin-1"))
    out.write(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        out.write(f"{off:010d} 00000 n \n".encode("latin-1"))
    out.write(
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode(
            "latin-1"
        )
    )
    return out.getvalue()


def export_compliance_report(
    session: SessionInfoResponse,
    report_type: Literal["evidence_index", "assurance_report"],
    export_format: Literal["csv", "pdf"],
    owner_id: UUID | None = None,
    assessment_period: str | None = None,
    status_filter: str | None = None,
) -> tuple[bytes, str, str]:
    """Generate CSV or PDF report matching live filtered dashboard totals 100%."""
    summary = get_dashboard_summary(
        session=session,
        owner_id=owner_id,
        assessment_period=assessment_period,
        status_filter=status_filter,
    )
    now_wat = datetime.now(timezone.utc) + timedelta(hours=1)
    wat_stamp = now_wat.strftime("%Y-%m-%d %H:%M WAT")
    file_stamp = now_wat.strftime("%Y%m%d")
    applied_filters = (
        f"owner_id={owner_id or 'ALL'}; "
        f"assessment_period={assessment_period or 'ALL'}; "
        f"status={status_filter or 'ALL'}"
    )

    record_external_audit_event(
        session=session,
        action="REPORT_EXPORTED",
        target_type="report",
        target_id=report_type,
        summary=f"Exported {report_type}.{export_format} ({applied_filters}).",
    )

    if export_format == "csv":
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(["RemediateHQ Export", report_type])
        writer.writerow(["Tenant", "PayBridge NG (NIST CSF 2.0)"])
        writer.writerow(["Generated By", f"{session.user.full_name} ({session.user.role})"])
        writer.writerow(["Generated At", wat_stamp])
        writer.writerow(["Applied Filters", applied_filters])
        writer.writerow(["Compliance Notice", NON_CERTIFICATION_DISCLAIMER])
        writer.writerow([])

        if report_type == "evidence_index":
            writer.writerow(["Total Matching Evidence Items", len(summary.evidence_items)])
            writer.writerow([])
            writer.writerow(
                [
                    "Evidence ID",
                    "Control ID",
                    "NIST CSF 2.0",
                    "Domain",
                    "Title",
                    "Assigned Owner",
                    "Assessment Period",
                    "Evidence Status",
                    "Current Version",
                    "Due Date",
                    "Expiry Date",
                    "Latest Reviewer Decision & Comment",
                ]
            )
            for ev in summary.evidence_items:
                latest = ev.versions[0] if ev.versions else None
                decision_text = (
                    f"{latest.review_decision or 'Pending Review'}"
                    f"{': ' + latest.reviewer_comment if latest.reviewer_comment else ''}"
                    if latest
                    else "No submissions yet"
                )
                writer.writerow(
                    [
                        _sanitize_csv_cell(ev.id),
                        _sanitize_csv_cell(ev.control_id),
                        _sanitize_csv_cell(ev.nist_csf_code),
                        _sanitize_csv_cell(ev.domain),
                        _sanitize_csv_cell(ev.title),
                        _sanitize_csv_cell(ev.owner_name),
                        _sanitize_csv_cell(ev.assessment_period),
                        _sanitize_csv_cell(ev.status),
                        _sanitize_csv_cell(f"v{ev.current_version}"),
                        _sanitize_csv_cell(ev.due_date.isoformat()),
                        _sanitize_csv_cell(ev.expiry_date.isoformat() if ev.expiry_date else "N/A"),
                        _sanitize_csv_cell(decision_text),
                    ]
                )
        else:
            k = summary.kpis
            writer.writerow(["KPI Metric", "Live Count"])
            writer.writerow(["Total Controls", k.total_controls])
            writer.writerow(["Effective Controls", k.controls_effective])
            writer.writerow(["Ineffective Controls", k.controls_ineffective])
            writer.writerow(["Not Assessed Controls", k.controls_not_assessed])
            writer.writerow(["Outstanding Evidence Requests", k.outstanding_requests])
            writer.writerow(["Expired / Rejected Evidence Items", k.expired_or_rejected_evidence])
            writer.writerow(["Open Findings", k.open_findings])
            writer.writerow(["Overdue CAPAs", k.overdue_capas])
            writer.writerow([])
            writer.writerow(
                [
                    "Control ID",
                    "Title",
                    "Domain",
                    "NIST CSF 2.0",
                    "Owner",
                    "Evidence Status",
                    "Control Effectiveness",
                ]
            )
            for ctl in summary.controls:
                writer.writerow(
                    [
                        _sanitize_csv_cell(ctl.id),
                        _sanitize_csv_cell(ctl.title),
                        _sanitize_csv_cell(ctl.domain),
                        _sanitize_csv_cell(ctl.nist_csf_code),
                        _sanitize_csv_cell(ctl.owner_name),
                        _sanitize_csv_cell(ctl.evidence_status),
                        _sanitize_csv_cell(ctl.effectiveness_status),
                    ]
                )
            writer.writerow([])
            writer.writerow(
                [
                    "Finding ID",
                    "Control ID",
                    "Severity",
                    "Owner",
                    "Due Date",
                    "Status",
                    "Overdue",
                    "Reopen Reason",
                ]
            )
            for fnd in summary.findings:
                writer.writerow(
                    [
                        _sanitize_csv_cell(fnd.id),
                        _sanitize_csv_cell(fnd.control_id),
                        _sanitize_csv_cell(fnd.severity),
                        _sanitize_csv_cell(fnd.owner_name),
                        _sanitize_csv_cell(fnd.due_date.isoformat()),
                        _sanitize_csv_cell(fnd.status),
                        _sanitize_csv_cell("YES" if fnd.is_overdue else "NO"),
                        _sanitize_csv_cell(fnd.reopen_reason or ""),
                    ]
                )

        return (
            buf.getvalue().encode("utf-8"),
            "text/csv; charset=utf-8",
            f"remediatehq_{report_type}_{file_stamp}.csv",
        )

    # PDF Export
    k = summary.kpis
    pdf_lines = [
        f"RemediateHQ - {report_type.replace('_', ' ').title()} (PayBridge NG)",
        f"Generated By: {session.user.full_name} ({session.user.role}) | At: {wat_stamp}",
        f"Applied Filters: {applied_filters}",
        "----------------------------------------------------------------------------------------",
        NON_CERTIFICATION_DISCLAIMER[:100],
        NON_CERTIFICATION_DISCLAIMER[100:200],
        NON_CERTIFICATION_DISCLAIMER[200:],
        "----------------------------------------------------------------------------------------",
        (
            f"KPIs -> Total Controls: {k.total_controls} | Effective: {k.controls_effective} | "
            f"Ineffective: {k.controls_ineffective} | Not Assessed: {k.controls_not_assessed}"
        ),
        (
            f"KPIs -> Outstanding Requests: {k.outstanding_requests} | Expired/Rejected: "
            f"{k.expired_or_rejected_evidence} | Open Findings: {k.open_findings} | Overdue CAPAs: {k.overdue_capas}"
        ),
        "",
    ]

    if report_type == "evidence_index":
        pdf_lines.append(f"EVIDENCE INDEX ({len(summary.evidence_items)} items)")
        for ev in summary.evidence_items:
            pdf_lines.append(
                f"{ev.id} | {ev.control_id} ({ev.nist_csf_code}) | {ev.status} | v{ev.current_version} | "
                f"{ev.owner_name} | {ev.assessment_period} | {ev.title[:38]}"
            )
    else:
        pdf_lines.append(f"DECOUPLED CONTROL POSTURE ({len(summary.controls)} controls)")
        for ctl in summary.controls:
            pdf_lines.append(
                f"{ctl.id} | {ctl.nist_csf_code} | Ev:{ctl.evidence_status} | "
                f"Eff:{ctl.effectiveness_status} | {ctl.owner_name} | {ctl.title[:34]}"
            )
        pdf_lines.append("")
        pdf_lines.append(f"CAPA FINDINGS ({len(summary.findings)} findings)")
        for fnd in summary.findings:
            overdue_tag = " [OVERDUE]" if fnd.is_overdue else ""
            pdf_lines.append(
                f"{fnd.id} | {fnd.control_id} | {fnd.severity} | {fnd.status}{overdue_tag} | "
                f"Due {fnd.due_date.isoformat()} | {fnd.title[:38]}"
            )

    return (
        _build_simple_pdf(pdf_lines),
        "application/pdf",
        f"remediatehq_{report_type}_{file_stamp}.pdf",
    )


_REPORT_EMAIL_RATE_LIMIT = 5
_REPORT_EMAIL_WINDOW_SECONDS = 15 * 60
_report_email_hits: dict[UUID, list[datetime]] = {}


async def email_compliance_report(
    payload: ReportEmailRequest,
    session: SessionInfoResponse,
) -> ReportEmailResponse:
    """Email a live-filtered CSV/PDF compliance report as an attachment with strict RBAC & anti-relay guards."""
    if session.user.role == "USER":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Standard USER accounts cannot export or email GRC compliance reports.",
        )

    caller_email = session.user.email.strip().lower()
    requested_email = (payload.recipient_email or "").strip().lower() or caller_email
    is_privileged = session.user.role in PRIVILEGED_ROLES

    if not is_privileged and requested_email != caller_email:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only email exported reports to your own verified account email.",
        )

    directory_emails = {u.email.strip().lower() for u in list_directory_users()}
    directory_emails.add(caller_email)
    if requested_email not in directory_emails:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Recipient must be an active registered RemediateHQ user (open-relay delivery is blocked).",
        )

    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(seconds=_REPORT_EMAIL_WINDOW_SECONDS)
    with _grc_store.lock:
        recent = [ts for ts in _report_email_hits.get(session.user.id, []) if ts > cutoff]
        if len(recent) >= _REPORT_EMAIL_RATE_LIMIT:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Report email rate limit reached (max 5 per 15 minutes). Please wait before sending again.",
            )
        recent.append(now)
        _report_email_hits[session.user.id] = recent

    payload_bytes, media_type, filename = export_compliance_report(
        session=session,
        report_type=payload.type,
        export_format=payload.format,
        owner_id=payload.owner_id,
        assessment_period=payload.assessment_period,
        status_filter=payload.status,
    )

    clean_note = ""
    if payload.note:
        clean_note = "".join(
            ch for ch in payload.note.strip() if ch.isprintable() and ch not in "<>{}"
        )[:240]

    report_title = payload.type.replace("_", " ").title()
    wat_stamp = now.astimezone(WAT_TZ).strftime("%Y-%m-%d %H:%M WAT")
    subject = f"RemediateHQ {report_title} ({payload.format.upper()}) — {wat_stamp}"
    note_block = f"\nSender Note: {clean_note}\n" if clean_note else ""
    body = (
        f"Attached is the live-filtered {report_title} ({filename}) exported from RemediateHQ.\n\n"
        f"Generated By: {session.user.full_name} ({session.user.role})\n"
        f"Generated At: {wat_stamp}\n"
        f"{note_block}\n"
        f"{NON_CERTIFICATION_DISCLAIMER}"
    )

    try:
        delivery_status = await send_transactional_email(
            [requested_email],
            subject,
            body,
            attachments=[(filename, payload_bytes, media_type)],
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Unable to dispatch report email right now. You can still download the file directly.",
        ) from exc

    audit_rec = _AuditRecord(
        id=uuid4(),
        actor_id=session.user.id,
        actor_name=session.user.full_name,
        actor_role=session.user.role,
        action="REPORT_EMAILED",
        target_type="report",
        target_id=filename[:40],
        summary=f"Emailed {report_title} ({payload.format.upper()}) to {requested_email} ({delivery_status}).",
        created_at=now,
    )
    with _grc_store.lock:
        db = _open_grc_db_session()
        try:
            if db is not None:
                _ensure_db_user_row(db, session.user.id, _user_lookup(), session.user)
                _add_audit_log_db(db, audit_rec)
                db.commit()
        except Exception:
            if db is not None:
                db.rollback()
        finally:
            if db is not None:
                db.close()
        _grc_store.audit_logs.append(audit_rec)

    return ReportEmailResponse(
        filename=filename,
        format=payload.format,
        recipient_email=requested_email,
        delivery_status=delivery_status,
        message=f"Sent {filename} to {requested_email}.",
    )


def get_admin_calendar(
    session: SessionInfoResponse,
    year: int | None = None,
    month: int | None = None,
) -> AdminCalendarResponse:
    """Build monthly Work & Deadline Calendar for Admins (private work days + live deadlines)."""
    if session.user.role not in PRIVILEGED_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Work & Deadline Calendar is restricted to ADMIN and SUPER_ADMIN.",
        )

    import calendar

    today = _today_wat()
    target_year = year if year is not None else today.year
    target_month = month if month is not None else today.month
    if target_year < 2020 or target_year > 2100 or target_month < 1 or target_month > 12:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid calendar year or month.",
        )

    month_prefix = f"{target_year:04d}-{target_month:02d}-"
    month_label = f"{calendar.month_name[target_month]} {target_year}"
    events: list[AdminCalendarEventRead] = []

    work_summary = get_admin_work_time(session)
    for bucket in work_summary.daily_hours:
        if bucket.date.startswith(month_prefix):
            events.append(
                AdminCalendarEventRead(
                    id=f"work-{bucket.date}",
                    date=bucket.date,
                    category="work_session",
                    title="My Admin Work Session",
                    subtitle=f"{bucket.session_count} session(s) logged · View hours in Profile",
                    status="Tracked",
                    href="/settings",
                    hours_worked=None,
                )
            )

    evidence_items = list_evidence_items()
    for ev in evidence_items:
        due_str = ev.due_date.isoformat()
        if due_str.startswith(month_prefix):
            events.append(
                AdminCalendarEventRead(
                    id=f"ev-due-{ev.id}",
                    date=due_str,
                    category="evidence_due",
                    title=f"{ev.id}: {ev.title}",
                    subtitle=f"{ev.control_id} · {ev.owner_name}",
                    status=ev.status,
                    href=f"/evidence?highlight={ev.id}",
                )
            )
        if ev.expiry_date is not None:
            exp_str = ev.expiry_date.isoformat()
            if exp_str.startswith(month_prefix):
                events.append(
                    AdminCalendarEventRead(
                        id=f"ev-exp-{ev.id}",
                        date=exp_str,
                        category="evidence_expiry",
                        title=f"Expiry: {ev.id} {ev.title}",
                        subtitle=f"{ev.control_id} · Renewal checkpoint",
                        status=ev.status,
                        href=f"/evidence?highlight={ev.id}",
                    )
                )

    findings_list = list_findings()
    for fnd in findings_list:
        due_str = fnd.due_date.isoformat()
        if due_str.startswith(month_prefix):
            events.append(
                AdminCalendarEventRead(
                    id=f"capa-due-{fnd.id}",
                    date=due_str,
                    category="capa_due",
                    title=f"CAPA {fnd.id}: {fnd.title}",
                    subtitle=f"{fnd.control_id} · {fnd.owner_name}",
                    status="Overdue" if fnd.is_overdue else fnd.status,
                    severity=fnd.severity,
                    href=f"/findings?highlight={fnd.id}",
                )
            )

    # Monthly governance milestones tailored to PayBridge NG & NIST CSF 2.0 assurance cadence
    last_day = calendar.monthrange(target_year, target_month)[1]
    milestones: list[tuple[date, str, str, str]] = [
        (
            date(target_year, target_month, 5),
            "Monthly Access & Session Hygiene Review",
            "Audit Admin session TTL enforcement and RBAC roster",
            "/super-admin" if session.user.role == "SUPER_ADMIN" else "/audit-log",
        ),
        (
            date(target_year, target_month, 15),
            "Mid-Month Evidence & Control Check-In",
            "Follow up requested and expiring PayBridge NG artifacts",
            "/evidence",
        ),
        (
            date(target_year, target_month, last_day),
            "Quarterly Assurance Pack Export" if target_month in (3, 6, 9, 12) else "Monthly Assurance Digest Export",
            "Verify decoupled Effectiveness vs. Evidence totals before export",
            "/reports",
        ),
    ]
    for m_date, m_title, m_sub, m_href in milestones:
        events.append(
            AdminCalendarEventRead(
                id=f"milestone-{m_date.isoformat()}",
                date=m_date.isoformat(),
                category="milestone",
                title=m_title,
                subtitle=m_sub,
                status="Scheduled",
                href=m_href,
            )
        )

    events.sort(key=lambda item: (item.date, item.category, item.title))
    return AdminCalendarResponse(
        year=target_year,
        month=target_month,
        month_label=month_label,
        events=events,
    )
