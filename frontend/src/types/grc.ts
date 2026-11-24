export type UserRole =
  | "CONTROL_OWNER"
  | "EVIDENCE_REVIEWER"
  | "READ_ONLY_AUDITOR"
  | "ADMIN"
  | "SUPER_ADMIN";

export type AuthProviderType = "EMAIL_OTP" | "GOOGLE" | "MICROSOFT";

export type ControlDomain =
  | "Access Management"
  | "Asset Management"
  | "Backups"
  | "Incident Handling"
  | "Governance";

export type EvidenceStatus =
  | "Requested"
  | "Submitted"
  | "Under Review"
  | "Accepted"
  | "Rejected"
  | "Expired";

export type SubmissionType = "ENTRY" | "ATTACHMENT" | "LINK" | "MULTI";
export type EffectivenessStatus = "Not Assessed" | "Effective" | "Ineffective";
export type FindingSeverity = "Low" | "Medium" | "High" | "Critical";
export type FindingStatus =
  | "Open"
  | "Remediation Submitted"
  | "Closed"
  | "Reopened";

export type NotificationTriggerType =
  | "NEW_CASE_ASSIGNED"
  | "TASK_DESIGNATED_TO_OWNER"
  | "CASE_COMPLETED_WITH_SOLUTION"
  | "EVIDENCE_REJECTED"
  | "FINDING_REOPENED";

export interface AuthenticatedUser {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  domain_specialty: string | null;
}

export interface UserSummary {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  domain_specialty: string | null;
}

export interface OtpRequestPayload {
  email: string;
  turnstile_token: string;
  full_name?: string;
}

export interface OtpRequestResponse {
  status: "otp_sent";
  masked_email: string;
  expires_in_seconds: number;
  rate_limit_remaining: number;
  message: string;
  dev_otp_preview?: string | null;
}

export interface OtpVerifyPayload {
  email: string;
  otp_code: string;
}

export interface SessionInfoResponse {
  session_id: string;
  user: AuthenticatedUser;
  auth_provider: AuthProviderType;
  created_at: string;
  expires_at: string;
  ttl_policy_hours: number;
  remaining_seconds: number;
  is_non_sliding: boolean;
  lock_policy_minutes: number;
  lock_at: string | null;
  lock_remaining_seconds: number;
  is_locked: boolean;
}

export interface ResumeSessionPayload {
  turnstile_token: string;
}

export interface OAuthInitResponse {
  provider: "google" | "microsoft";
  authorization_url: string;
  state: string;
  code_challenge_method: "S256";
}

export interface ControlDetail {
  id: string;
  title: string;
  domain: ControlDomain;
  objective: string;
  owner_id: string;
  owner_name: string;
  owner_email: string;
  review_frequency: string;
  regulatory_reference: string;
  nist_csf_code: string;
  nist_mapping_explanation: string;
  evidence_status: EvidenceStatus;
  effectiveness_status: EffectivenessStatus;
  created_at: string;
}

export interface EvidenceVersionRead {
  id: string;
  evidence_id: string;
  version_number: number;
  submission_type: SubmissionType;
  entry_notes: string | null;
  external_link: string | null;
  storage_key: string | null;
  original_filename: string | null;
  submitted_by: string;
  submitted_by_name: string;
  submitted_at: string;
  review_decision: "Accepted" | "Rejected" | null;
  reviewer_id: string | null;
  reviewer_name: string | null;
  reviewer_comment: string | null;
  reviewed_at: string | null;
}

export interface EvidenceItemRead {
  id: string;
  control_id: string;
  control_title: string;
  nist_csf_code: string;
  domain: string;
  title: string;
  description: string;
  assessment_period: string;
  requested_by: string;
  requested_by_name: string;
  owner_id: string;
  owner_name: string;
  due_date: string;
  expiry_date: string | null;
  status: EvidenceStatus;
  current_version: number;
  is_expired: boolean;
  versions: EvidenceVersionRead[];
  created_at: string;
}

export interface ControlTestRead {
  id: string;
  control_id: string;
  control_title: string;
  nist_csf_code: string;
  evidence_id: string | null;
  tested_by: string;
  tested_by_name: string;
  test_procedure: string;
  sample_examined: string;
  expected_result: string;
  actual_result: string;
  conclusion: "Effective" | "Ineffective";
  tested_at: string;
}

export interface FindingRead {
  id: string;
  control_id: string;
  control_title: string;
  nist_csf_code: string;
  control_test_id: string | null;
  title: string;
  severity: FindingSeverity;
  raised_by: string;
  raised_by_name: string;
  raised_by_email: string;
  owner_id: string;
  owner_name: string;
  corrective_action_plan: string;
  recommendations: string | null;
  due_date: string;
  status: FindingStatus;
  is_overdue: boolean;
  remediation_notes: string | null;
  remediation_storage_key: string | null;
  remediation_link: string | null;
  verified_by: string | null;
  verified_by_name: string | null;
  reopen_reason: string | null;
  closed_at: string | null;
  created_at: string;
}

export interface NotificationEventRead {
  id: string;
  trigger_type: NotificationTriggerType;
  recipients: string[];
  subject: string;
  summary: string;
  related_entity_id: string;
  created_at: string;
}

export interface AuditLogRead {
  id: string;
  actor_id: string | null;
  actor_name: string;
  actor_role: string;
  action: string;
  target_type: string;
  target_id: string;
  summary: string;
  created_at: string;
}

export interface PinnedTaskCard {
  task_id: string;
  task_type: "EVIDENCE_REQUEST" | "CAPA_FINDING";
  control_id: string;
  nist_csf_code: string;
  title: string;
  description: string;
  owner_id: string;
  owner_name: string;
  due_date: string;
  status: string;
  days_until_due: number;
  action_href: string;
}

export interface DashboardKpis {
  total_controls: number;
  outstanding_requests: number;
  expired_or_rejected_evidence: number;
  controls_effective: number;
  controls_ineffective: number;
  controls_not_assessed: number;
  open_findings: number;
  overdue_capas: number;
}

export interface DashboardFilterOptions {
  owners: UserSummary[];
  assessment_periods: string[];
  statuses: string[];
}

export interface DashboardSummaryResponse {
  pinned_newest_task: PinnedTaskCard | null;
  kpis: DashboardKpis;
  filter_options: DashboardFilterOptions;
  controls: ControlDetail[];
  evidence_items: EvidenceItemRead[];
  findings: FindingRead[];
  recent_notifications: NotificationEventRead[];
  recent_audit_logs: AuditLogRead[];
}

export interface TestExecutionResult {
  test: ControlTestRead;
  created_finding: FindingRead | null;
}

export interface ActiveSessionRead {
  session_id: string;
  user_id: string;
  user_email: string;
  user_name: string;
  user_role: UserRole;
  auth_provider: AuthProviderType;
  created_at: string;
  expires_at: string;
  ttl_policy_hours: number;
  remaining_seconds: number;
  is_revoked: boolean;
  revoked_at: string | null;
  lock_policy_minutes?: number;
  lock_remaining_seconds?: number;
  is_locked?: boolean;
}

export interface GovernanceStatusResponse {
  turnstile_mode: "live_cloudflare" | "dev_sandbox" | "disabled_missing_key";
  email_otp_ttl_minutes: number;
  email_otp_rate_limit: string;
  email_otp_lockout_attempts: number;
  google_oauth_configured: boolean;
  microsoft_oauth_configured: boolean;
  standard_user_session_ttl_hours: number;
  admin_session_ttl_hours: number;
  standard_user_session_lock_minutes?: number;
  admin_session_lock_minutes?: number;
  cookie_flags: string;
  active_sessions_count: number;
}

export interface AttachmentDownloadResponse {
  evidence_id: string;
  version_number: number;
  original_filename: string;
  storage_key: string;
  signed_download_url: string;
  expires_in_seconds: number;
  authorized_role: UserRole;
}

export interface RoleElevationResult {
  user: UserSummary;
  revoked_sessions_count: number;
}
