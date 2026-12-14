export type UserRole =
  | "USER"
  | "CONTROL_OWNER"
  | "EVIDENCE_REVIEWER"
  | "READ_ONLY_AUDITOR"
  | "ADMIN"
  | "SUPER_ADMIN";

export type AuthProviderType = "EMAIL_OTP" | "PASSKEY";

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
  sound_enabled?: boolean;
  email_login_alerts?: boolean;
  email_task_alerts?: boolean;
  admin_presence_banners?: boolean;
  requires_passkey_enrollment?: boolean;
  compromise_locked?: boolean;
  compromise_locked_at?: string | null;
  compromise_lock_reason?: string | null;
  is_dpo?: boolean;
  privacy_consent_version?: string | null;
  privacy_consent_signed_at?: string | null;
  requires_privacy_consent?: boolean;
}

export interface UserSummary {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  domain_specialty: string | null;
  is_dpo?: boolean;
  aliases?: string[];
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
  auth_event?: "sign_in" | "sign_up";
  auth_email_status?: "sent" | "queued_sandbox" | "skipped_by_preference" | "failed" | null;
  is_otp_recovery?: boolean;
  is_restricted_recovery?: boolean;
  recovery_step_up_verified?: boolean;
  requires_recovery_step_up?: boolean;
  recovery_failed_attempts?: number;
  recovery_max_attempts?: number;
}

export interface AccountSettingsUpdatePayload {
  full_name?: string;
  sound_enabled?: boolean;
  email_login_alerts?: boolean;
  email_task_alerts?: boolean;
  admin_presence_banners?: boolean;
  requires_passkey_enrollment?: boolean;
  compromise_locked?: boolean;
  compromise_locked_at?: string | null;
  compromise_lock_reason?: string | null;
}

export interface UserSessionSummaryRead {
  session_id: string;
  auth_provider: AuthProviderType;
  created_at: string;
  expires_at: string;
  last_seen_at: string | null;
  current_route: string | null;
  current_activity: string | null;
  client_ip: string | null;
  user_agent: string | null;
  device_summary: string;
  ttl_policy_hours: number;
  remaining_seconds: number;
  lock_policy_minutes: number;
  lock_remaining_seconds: number;
  is_locked: boolean;
  is_revoked: boolean;
  revoked_at: string | null;
  is_current: boolean;
}

export type PresenceEventType =
  | "heartbeat"
  | "active_input"
  | "static_tick"
  | "away_flush"
  | "tab_close";

export type WorkTimerState = "active_input" | "static_counting" | "away";

export interface PresenceHeartbeatResponse {
  ok: boolean;
  last_seen_at: string;
  current_route: string;
  current_activity: string;
  worked_seconds: number;
  credited_seconds?: number;
  event_type?: PresenceEventType;
}

export interface DailyWorkHoursRead {
  date: string;
  worked_seconds: number;
  worked_hours: number;
  session_count: number;
}

export interface AdminWorkTimeResponse {
  user_id: string;
  current_session_seconds: number;
  today_seconds: number;
  last_7_days_seconds: number;
  total_seconds: number;
  today_hours: number;
  last_7_days_hours: number;
  total_hours: number;
  active_sessions_count: number;
  tracked_sessions_count: number;
  current_route: string | null;
  last_seen_at: string | null;
  daily_hours: DailyWorkHoursRead[];
}

export interface AdminMovementRead {
  action: string;
  target_type: string;
  target_id: string;
  summary: string;
  created_at: string;
  actor_name: string | null;
  actor_role: string | null;
}

export interface AdminPresenceMemberRead {
  user_id: string;
  full_name: string;
  email: string;
  role: "ADMIN" | "SUPER_ADMIN";
  domain_specialty: string | null;
  status: "online" | "locked" | "offline";
  is_online: boolean;
  is_self: boolean;
  current_route: string | null;
  current_activity: string | null;
  last_seen_at: string | null;
  active_sessions: number;
  recent_movements: AdminMovementRead[];
}

export interface AdminPresenceBannerEventRead {
  event_id: string;
  admin_id: string;
  admin_name: string;
  admin_role: "ADMIN" | "SUPER_ADMIN";
  event_type: "login" | "logout";
  auth_provider: string | null;
  occurred_at: string;
}

export interface AdminPresenceOverviewResponse {
  online_count: number;
  locked_count: number;
  total_admins: number;
  admins: AdminPresenceMemberRead[];
  activity_heatmap: number[];
  recent_flow: AdminMovementRead[];
  recent_auth_events: AdminPresenceBannerEventRead[];
}

export interface AdminAttendanceEntryRead {
  session_id: string;
  auth_provider: AuthProviderType;
  login_at: string;
  logout_at: string | null;
  last_seen_at: string | null;
  status: "active" | "locked" | "logged_out" | "expired";
  worked_seconds: number;
  worked_hours: number;
  wall_duration_seconds: number;
  device_summary: string;
  client_ip: string | null;
  current_route: string | null;
  key_actions: AdminMovementRead[];
}

export interface AdminAttendanceResponse {
  admin_id: string;
  admin_name: string;
  admin_role: "ADMIN" | "SUPER_ADMIN";
  total_sessions: number;
  total_worked_seconds: number;
  total_worked_hours: number;
  entries: AdminAttendanceEntryRead[];
}

export interface AdminCalendarEventRead {
  id: string;
  date: string;
  category: "work_session" | "evidence_due" | "evidence_expiry" | "capa_due" | "milestone";
  title: string;
  subtitle: string;
  status: string;
  severity: string | null;
  href: string;
  hours_worked: number | null;
}

export interface AdminCalendarResponse {
  year: number;
  month: number;
  month_label: string;
  events: AdminCalendarEventRead[];
}

export interface ResumeSessionPayload {
  turnstile_token: string;
}

export interface PasskeyCredentialRead {
  id: string;
  credential_id: string;
  device_name: string;
  transports: string[];
  sign_count: number;
  created_at: string;
  last_used_at: string | null;
  recovery_codes?: string[] | null;
}

export interface PasskeyOptionsResponse {
  challenge_id: string;
  public_key: Record<string, unknown>;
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
  sla_due_at?: string | null;
  sla_remaining_seconds?: number;
  sla_remaining_hours?: number;
  sla_label?: string;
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
  is_restricted_recovery?: boolean;
  recovery_step_up_verified?: boolean;
}

export interface GovernanceStatusResponse {
  turnstile_mode: "live_cloudflare" | "dev_sandbox" | "disabled_missing_key";
  email_otp_ttl_minutes: number;
  email_otp_rate_limit: string;
  email_otp_lockout_attempts: number;
  passkey_webauthn_enabled: boolean;
  webauthn_rp_id: string;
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

export interface RecoveryCodeStatusResponse {
  remaining_codes_count: number;
  total_codes_count: number;
  has_active_breakglass: boolean;
  breakglass_expires_at: string | null;
  compromise_locked: boolean;
  compromise_lock_reason: string | null;
}

export interface RecoveryCodesGeneratedResponse {
  recovery_codes: string[];
  generated_at: string;
  message: string;
}

export interface BreakglassRequestRead {
  id: string;
  user_id: string;
  user_email: string;
  user_name: string;
  user_role: UserRole;
  reason: string | null;
  client_ip: string | null;
  device_label: string | null;
  status: "PENDING" | "APPROVED" | "REJECTED";
  decided_by_email: string | null;
  decision_note: string | null;
  created_at: string;
  decided_at: string | null;
}

export interface BreakglassVoucherResponse {
  target_user_id: string;
  target_user_email: string;
  target_user_name: string;
  voucher_code: string;
  expires_at: string;
  approved_by_email: string;
  emailed_to_user?: boolean;
  message: string;
}

export interface CompromiseLockedAccountRead {
  user_id: string;
  email: string;
  full_name: string;
  role: UserRole;
  compromise_locked_at: string | null;
  compromise_lock_reason: string | null;
}

export interface CompromiseMonitoringOverviewResponse {
  monitored_recovery_sessions: ActiveSessionRead[];
  locked_accounts: CompromiseLockedAccountRead[];
  pending_breakglass_requests: BreakglassRequestRead[];
}

export interface CompromiseUnlockResponse {
  user_id: string;
  email: string;
  full_name: string;
  unlocked_by_email: string;
  unlocked_at: string;
  message: string;
}

export interface MessageRecipientGroup {
  id: string;
  name: string;
  description: string;
  badge: string;
  member_count: number;
  member_names: string[];
}

export interface InternalMessageRead {
  id: string;
  sender_id: string;
  sender_name: string;
  sender_email: string;
  sender_role: UserRole;
  recipient_id: string;
  recipient_name: string;
  recipient_email: string;
  recipient_role: UserRole;
  subject: string;
  body: string;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
  relayed_from_alias?: string | null;
  delivered_to_group?: string | null;
  delivered_count?: number;
}

export interface MessagesOverviewResponse {
  inbox: InternalMessageRead[];
  sent: InternalMessageRead[];
  unread_count: number;
  allowed_recipients: UserSummary[];
  recipient_groups?: MessageRecipientGroup[];
}

export interface ContactAliasRead {
  id: string;
  primary_user_id: string;
  primary_user_name: string;
  primary_user_email: string;
  alias_email: string;
  alias_label?: string | null;
  created_at: string;
}

export interface SuggestedAliasMatch {
  alias_email: string;
  persona_name: string;
  primary_user_id: string;
  primary_user_name: string;
  primary_user_email: string;
}

export interface ContactAliasOverviewResponse {
  aliases: ContactAliasRead[];
  suggested_matches: SuggestedAliasMatch[];
}

export type AdminRoomMessageType = "CHAT" | "TASK_NOTE" | "HANDOFF";

export interface AdminRoomMessageRead {
  id: string;
  author_id: string;
  author_name: string;
  author_email: string;
  author_role: UserRole;
  message_type: AdminRoomMessageType;
  content: string;
  related_case_id?: string | null;
  is_pinned: boolean;
  created_at: string;
}

export interface MemberWorkProgressRead {
  user_id: string;
  full_name: string;
  email: string;
  role: UserRole;
  domain_specialty: string | null;
  total_assigned: number;
  completed_count: number;
  in_progress_count: number;
  overdue_count: number;
  open_findings_count: number;
  completion_pct: number;
  presence_status: "online" | "away" | "offline";
  latest_task_title: string | null;
}

export interface AdminRoomOverviewResponse {
  pinned_notes: AdminRoomMessageRead[];
  messages: AdminRoomMessageRead[];
  work_progress_tracker: MemberWorkProgressRead[];
  generated_at: string;
}

export type DsarRequestType = "DATA_EXPORT" | "DELETE_PERSONAL_DATA" | "DELETE_ACCOUNT";
export type DsarStatus =
  | "PENDING_APPROVAL"
  | "APPROVED_RELEASED"
  | "DOWNLOADED"
  | "REJECTED"
  | "EXPIRED"
  | "COMPLETED";

export interface PrivacyConsentReceiptRead {
  id: string;
  user_id: string;
  agreement_version: string;
  signed_name: string;
  accepted_data_processing: boolean;
  accepted_confidentiality: boolean;
  accepted_data_rights: boolean;
  signed_at: string;
}

export interface DsarRequestRead {
  id: string;
  user_id: string;
  user_name: string;
  user_email: string;
  user_role: UserRole;
  request_type: DsarRequestType;
  status: DsarStatus;
  verified_method: string;
  requested_at: string;
  approved_by_id?: string | null;
  approved_by_name?: string | null;
  approved_at?: string | null;
  rejection_reason?: string | null;
  release_expires_at?: string | null;
  days_remaining?: number | null;
  downloaded_at?: string | null;
  reminder_count: number;
  last_reminder_at?: string | null;
}

export interface UserPrivacyOverviewResponse {
  current_agreement_version: string;
  requires_consent: boolean;
  latest_consent: PrivacyConsentReceiptRead | null;
  dsar_requests: DsarRequestRead[];
}

export interface AdminDsarQueueResponse {
  can_approve: boolean;
  requests: DsarRequestRead[];
  dpo_users: UserSummary[];
}

export type RoleUpgradeStatus = "PENDING" | "APPROVED" | "DECLINED";

export interface RoleUpgradeRequestRead {
  id: string;
  user_id: string;
  user_name: string;
  user_email: string;
  current_role: UserRole;
  requested_role: UserRole;
  justification: string;
  status: RoleUpgradeStatus;
  decided_by_id?: string | null;
  decided_by_name?: string | null;
  decision_note?: string | null;
  created_at: string;
  decided_at?: string | null;
  can_decide: boolean;
}
