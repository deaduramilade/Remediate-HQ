import { getApiBaseUrl } from "@/lib/api-config";
import type {
  ActiveSessionRead,
  AdminAttendanceResponse,
  AdminCalendarResponse,
  AdminDsarQueueResponse,
  AdminPresenceOverviewResponse,
  AdminRoomMessageRead,
  AdminRoomMessageType,
  AdminRoomOverviewResponse,
  AttachmentDownloadResponse,
  AuditLogRead,
  BreakglassRequestRead,
  BreakglassVoucherResponse,
  CompromiseMonitoringOverviewResponse,
  CompromiseUnlockResponse,
  ContactAliasOverviewResponse,
  ContactAliasRead,
  ControlDetail,
  ControlDomain,
  ControlTestRead,
  DashboardSummaryResponse,
  DsarRequestRead,
  EvidenceItemRead,
  FindingRead,
  FindingSeverity,
  GovernanceStatusResponse,
  InternalMessageRead,
  MessagesOverviewResponse,
  NotificationEventRead,
  PrivacyConsentReceiptRead,
  RoleElevationResult,
  RoleUpgradeRequestRead,
  SubmissionType,
  TestExecutionResult,
  UserPrivacyOverviewResponse,
  UserRole,
  UserSummary,
} from "@/types/grc";

export class GrcApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "GrcApiError";
    this.status = status;
  }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    if (typeof window !== "undefined") {
      if (response.status === 423) {
        window.dispatchEvent(new CustomEvent("rhq:session-locked"));
      } else if (response.status === 401) {
        window.dispatchEvent(new CustomEvent("rhq:session-expired"));
      }
    }
    let message = `GRC API returned HTTP ${response.status}.`;
    try {
      const data = (await response.json()) as { detail?: unknown };
      if (typeof data.detail === "string" && data.detail.trim()) {
        message = data.detail;
      } else if (Array.isArray(data.detail) && data.detail.length > 0) {
        const first = data.detail[0] as { msg?: string };
        if (first?.msg) message = first.msg;
      }
    } catch {
      // Keep fallback message
    }
    throw new GrcApiError(message, response.status);
  }

  return (await response.json()) as T;
}

export function fetchDashboardSummary(filters?: {
  owner_id?: string;
  assessment_period?: string;
  status?: string;
}): Promise<DashboardSummaryResponse> {
  const params = new URLSearchParams();
  if (filters?.owner_id) params.set("owner_id", filters.owner_id);
  if (filters?.assessment_period) params.set("assessment_period", filters.assessment_period);
  if (filters?.status) params.set("status", filters.status);
  const query = params.toString();
  return requestJson<DashboardSummaryResponse>(
    `/api/grc/dashboard${query ? `?${query}` : ""}`
  );
}

export function fetchDirectoryUsers(): Promise<UserSummary[]> {
  return requestJson<UserSummary[]>("/api/grc/users");
}

export function fetchControls(filters?: {
  domain?: string;
  effectiveness_status?: string;
  owner_id?: string;
}): Promise<ControlDetail[]> {
  const params = new URLSearchParams();
  if (filters?.domain) params.set("domain", filters.domain);
  if (filters?.effectiveness_status) {
    params.set("effectiveness_status", filters.effectiveness_status);
  }
  if (filters?.owner_id) params.set("owner_id", filters.owner_id);
  const query = params.toString();
  return requestJson<ControlDetail[]>(`/api/grc/controls${query ? `?${query}` : ""}`);
}

export function createControlRecord(payload: {
  id?: string;
  title: string;
  domain: ControlDomain;
  objective: string;
  owner_id: string;
  review_frequency: string;
  regulatory_reference: string;
  nist_csf_code: string;
  nist_mapping_explanation: string;
}): Promise<ControlDetail> {
  return requestJson<ControlDetail>("/api/grc/controls", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchEvidenceItems(filters?: {
  status?: string;
  assessment_period?: string;
  owner_id?: string;
}): Promise<EvidenceItemRead[]> {
  const params = new URLSearchParams();
  if (filters?.status) params.set("status", filters.status);
  if (filters?.assessment_period) params.set("assessment_period", filters.assessment_period);
  if (filters?.owner_id) params.set("owner_id", filters.owner_id);
  const query = params.toString();
  return requestJson<EvidenceItemRead[]>(`/api/grc/evidence${query ? `?${query}` : ""}`);
}

export function fetchMySubmittedCases(): Promise<EvidenceItemRead[]> {
  return requestJson<EvidenceItemRead[]>("/api/grc/cases/mine");
}

export function submitMultimodalIntake(payload: {
  control_id?: string;
  domain?: ControlDomain;
  title: string;
  description: string;
  assessment_period: string;
  due_date: string;
  submission_type?: SubmissionType;
  entry_notes?: string;
  external_link?: string;
  original_filename?: string;
  attachment_content_base64?: string;
  attachment_mime_type?: string;
  preferred_owner_id?: string;
}): Promise<EvidenceItemRead> {
  return requestJson<EvidenceItemRead>("/api/grc/intake", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function overrideEvidenceOwner(
  evidenceId: string,
  payload: { new_owner_id: string; reason: string }
): Promise<EvidenceItemRead> {
  return requestJson<EvidenceItemRead>(`/api/grc/intake/${evidenceId}/assign`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function submitEvidenceVersion(
  evidenceId: string,
  payload: {
    submission_type: SubmissionType;
    entry_notes?: string;
    external_link?: string;
    original_filename?: string;
    attachment_content_base64?: string;
    attachment_mime_type?: string;
  }
): Promise<EvidenceItemRead> {
  return requestJson<EvidenceItemRead>(
    `/api/grc/evidence/${encodeURIComponent(evidenceId)}/submissions`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = result.indexOf(",");
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error("Could not read selected file."));
    reader.readAsDataURL(file);
  });
}

export async function downloadEvidenceAttachmentBytes(
  evidenceId: string,
  versionNumber: number,
  fallbackFilename?: string
): Promise<{ blob: Blob; filename: string }> {
  const response = await fetch(
    `${getApiBaseUrl()}/api/grc/evidence/${encodeURIComponent(evidenceId)}/versions/${versionNumber}/artifact`,
    { method: "GET", credentials: "include" }
  );
  if (!response.ok) {
    let message = `Attachment download failed (HTTP ${response.status}).`;
    try {
      const data = (await response.json()) as { detail?: string };
      if (typeof data.detail === "string" && data.detail.trim()) message = data.detail;
    } catch {
      // Keep fallback message
    }
    throw new GrcApiError(message, response.status);
  }
  const disposition = response.headers.get("content-disposition") || "";
  const match = disposition.match(/filename="([^"]+)"/i);
  const filename = match?.[1] || fallbackFilename || `${evidenceId}-v${versionNumber}`;
  return { blob: await response.blob(), filename };
}

export function submitEvidenceReview(
  evidenceId: string,
  payload: {
    status: "Under Review" | "Accepted" | "Rejected";
    reviewer_comment?: string;
  }
): Promise<EvidenceItemRead> {
  return requestJson<EvidenceItemRead>(`/api/grc/evidence/${evidenceId}/review`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchControlTests(): Promise<ControlTestRead[]> {
  return requestJson<ControlTestRead[]>("/api/grc/testing");
}

export function executeControlTest(payload: {
  control_id: string;
  evidence_id?: string;
  test_procedure: string;
  sample_examined: string;
  expected_result: string;
  actual_result: string;
  conclusion: "Effective" | "Ineffective";
  auto_create_finding?: boolean;
  finding_title?: string;
  finding_severity?: FindingSeverity;
  finding_corrective_action?: string;
  finding_due_date?: string;
}): Promise<TestExecutionResult> {
  return requestJson<TestExecutionResult>("/api/grc/testing", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchFindings(filters?: {
  status?: string;
  owner_id?: string;
}): Promise<FindingRead[]> {
  const params = new URLSearchParams();
  if (filters?.status) params.set("status", filters.status);
  if (filters?.owner_id) params.set("owner_id", filters.owner_id);
  const query = params.toString();
  return requestJson<FindingRead[]>(`/api/grc/findings${query ? `?${query}` : ""}`);
}

export function createFindingRecord(payload: {
  control_id: string;
  title: string;
  severity: FindingSeverity;
  owner_id?: string;
  corrective_action_plan: string;
  recommendations?: string;
  due_date: string;
}): Promise<FindingRead> {
  return requestJson<FindingRead>("/api/grc/findings", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function submitFindingRemediation(
  findingId: string,
  payload: {
    remediation_notes: string;
    remediation_link?: string;
    remediation_filename?: string;
  }
): Promise<FindingRead> {
  return requestJson<FindingRead>(`/api/grc/findings/${findingId}/remediate`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function verifyFindingClosure(
  findingId: string,
  payload: { verification_summary: string }
): Promise<FindingRead> {
  return requestJson<FindingRead>(`/api/grc/findings/${findingId}/verify`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function reopenFindingRecord(
  findingId: string,
  payload: { reopen_reason: string }
): Promise<FindingRead> {
  return requestJson<FindingRead>(`/api/grc/findings/${findingId}/reopen`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchAuditLogs(filters?: {
  action?: string;
  target_type?: string;
}): Promise<AuditLogRead[]> {
  const params = new URLSearchParams();
  if (filters?.action) params.set("action", filters.action);
  if (filters?.target_type) params.set("target_type", filters.target_type);
  const query = params.toString();
  return requestJson<AuditLogRead[]>(`/api/grc/audit-logs${query ? `?${query}` : ""}`);
}

export async function downloadComplianceReport(params: {
  type: "evidence_index" | "assurance_report";
  format: "csv" | "pdf";
  owner_id?: string;
  assessment_period?: string;
  status?: string;
}): Promise<{ filename: string }> {
  const query = new URLSearchParams({
    type: params.type,
    format: params.format,
  });
  if (params.owner_id) query.set("owner_id", params.owner_id);
  if (params.assessment_period) query.set("assessment_period", params.assessment_period);
  if (params.status) query.set("status", params.status);

  const response = await fetch(`${getApiBaseUrl()}/api/grc/reports/export?${query.toString()}`, {
    method: "GET",
    credentials: "include",
  });

  if (!response.ok) {
    if (typeof window !== "undefined") {
      if (response.status === 423) {
        window.dispatchEvent(new CustomEvent("rhq:session-locked"));
      } else if (response.status === 401) {
        window.dispatchEvent(new CustomEvent("rhq:session-expired"));
      }
    }
    throw new GrcApiError(`Report export failed (HTTP ${response.status}).`, response.status);
  }

  const blob = await response.blob();
  const disposition = response.headers.get("content-disposition") || "";
  const match = disposition.match(/filename="([^"]+)"/);
  const filename = match?.[1] || `remediatehq_${params.type}.${params.format}`;

  const objectUrl = window.URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.URL.revokeObjectURL(objectUrl);

  return { filename };
}

export function requestProtectedAttachmentDownload(
  evidenceId: string,
  versionNumber: number
): Promise<AttachmentDownloadResponse> {
  return requestJson<AttachmentDownloadResponse>(
    `/api/grc/evidence/${evidenceId}/versions/${versionNumber}/download`
  );
}

export function updateControlRecord(
  controlId: string,
  payload: {
    title: string;
    domain: ControlDomain;
    objective: string;
    owner_id: string;
    review_frequency: string;
    regulatory_reference: string;
    nist_csf_code: string;
    nist_mapping_explanation: string;
  }
): Promise<ControlDetail> {
  return requestJson<ControlDetail>(`/api/grc/controls/${controlId}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function inviteStandardUser(payload: {
  email: string;
  full_name: string;
  role: "CONTROL_OWNER" | "EVIDENCE_REVIEWER" | "READ_ONLY_AUDITOR";
  domain_specialty?: string;
}): Promise<UserSummary> {
  return requestJson<UserSummary>("/api/grc/admin/users", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateUserRoleSuperAdmin(
  userId: string,
  payload: { role: UserRole; domain_specialty?: string }
): Promise<RoleElevationResult> {
  return requestJson<RoleElevationResult>(`/api/grc/super-admin/users/${userId}/role`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function fetchSuperAdminSessions(): Promise<ActiveSessionRead[]> {
  return requestJson<ActiveSessionRead[]>("/api/grc/super-admin/sessions");
}

export function revokeSessionKillSwitch(sessionId: string): Promise<ActiveSessionRead> {
  return requestJson<ActiveSessionRead>(`/api/grc/super-admin/sessions/${sessionId}`, {
    method: "DELETE",
  });
}

export function fetchSuperAdminGovernance(): Promise<GovernanceStatusResponse> {
  return requestJson<GovernanceStatusResponse>("/api/grc/super-admin/governance");
}

export function fetchCompromiseMonitoring(): Promise<CompromiseMonitoringOverviewResponse> {
  return requestJson<CompromiseMonitoringOverviewResponse>(
    "/api/grc/super-admin/compromise-monitoring"
  );
}

export function issueSuperAdminBreakglass(
  userId: string,
  sendEmail = true
): Promise<BreakglassVoucherResponse> {
  return requestJson<BreakglassVoucherResponse>(
    `/api/grc/super-admin/users/${encodeURIComponent(userId)}/recovery-breakglass?send_email=${sendEmail ? "true" : "false"}`,
    { method: "POST" }
  );
}

export function decideBreakglassRequest(
  requestId: string,
  payload: { decision: "APPROVE" | "REJECT"; send_email?: boolean; decision_note?: string }
): Promise<BreakglassVoucherResponse | BreakglassRequestRead> {
  return requestJson<BreakglassVoucherResponse | BreakglassRequestRead>(
    `/api/grc/super-admin/breakglass-requests/${encodeURIComponent(requestId)}/decide`,
    { method: "POST", body: JSON.stringify(payload) }
  );
}

export function unlockCompromiseAccount(userId: string): Promise<CompromiseUnlockResponse> {
  return requestJson<CompromiseUnlockResponse>(
    `/api/grc/super-admin/users/${userId}/unlock-compromise`,
    { method: "POST" }
  );
}

export function fetchAdminPresence(): Promise<AdminPresenceOverviewResponse> {
  return requestJson<AdminPresenceOverviewResponse>("/api/grc/admin/presence");
}

export function fetchAdminAttendance(): Promise<AdminAttendanceResponse> {
  return requestJson<AdminAttendanceResponse>("/api/grc/admin/attendance");
}

export function fetchAdminCalendar(params?: {
  year?: number;
  month?: number;
}): Promise<AdminCalendarResponse> {
  const query = new URLSearchParams();
  if (params?.year !== undefined) query.set("year", String(params.year));
  if (params?.month !== undefined) query.set("month", String(params.month));
  const qs = query.toString();
  return requestJson<AdminCalendarResponse>(`/api/grc/admin/calendar${qs ? `?${qs}` : ""}`);
}

export function fetchMessagesOverview(): Promise<MessagesOverviewResponse> {
  return requestJson<MessagesOverviewResponse>("/api/grc/messages");
}

export function sendInternalMessage(payload: {
  recipient_id?: string;
  recipient_query?: string;
  subject: string;
  body: string;
}): Promise<InternalMessageRead> {
  return requestJson<InternalMessageRead>("/api/grc/messages", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function markInternalMessageRead(messageId: string): Promise<InternalMessageRead> {
  return requestJson<InternalMessageRead>(`/api/grc/messages/${messageId}/read`, {
    method: "PATCH",
  });
}

export function fetchContactAliases(): Promise<ContactAliasOverviewResponse> {
  return requestJson<ContactAliasOverviewResponse>("/api/grc/admin/contact-aliases");
}

export function linkContactAlias(payload: {
  primary_user_id: string;
  alias_email: string;
  alias_label?: string;
}): Promise<ContactAliasRead> {
  return requestJson<ContactAliasRead>("/api/grc/admin/contact-aliases", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function unlinkContactAlias(aliasId: string): Promise<{ status: string; alias_email: string }> {
  return requestJson<{ status: string; alias_email: string }>(
    `/api/grc/admin/contact-aliases/${aliasId}`,
    { method: "DELETE" }
  );
}

export function fetchAdminRoomOverview(): Promise<AdminRoomOverviewResponse> {
  return requestJson<AdminRoomOverviewResponse>("/api/grc/admin/room");
}

export function postAdminRoomMessage(payload: {
  content: string;
  message_type: AdminRoomMessageType;
  related_case_id?: string;
  is_pinned?: boolean;
}): Promise<AdminRoomMessageRead> {
  return requestJson<AdminRoomMessageRead>("/api/grc/admin/room/messages", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function toggleAdminRoomPin(messageId: string): Promise<AdminRoomMessageRead> {
  return requestJson<AdminRoomMessageRead>(`/api/grc/admin/room/messages/${messageId}/pin`, {
    method: "PATCH",
  });
}

export function fetchUserPrivacyOverview(): Promise<UserPrivacyOverviewResponse> {
  return requestJson<UserPrivacyOverviewResponse>("/api/grc/privacy/overview");
}

export function signPrivacyAgreement(payload: {
  signed_name: string;
  accepted_data_processing: boolean;
  accepted_confidentiality: boolean;
  accepted_data_rights: boolean;
}): Promise<PrivacyConsentReceiptRead> {
  return requestJson<PrivacyConsentReceiptRead>("/api/grc/privacy/consent", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function requestDsarDataExport(payload: {
  verification_method: "PASSKEY_SESSION" | "EMAIL_OTP";
  otp_code?: string;
}): Promise<DsarRequestRead> {
  return requestJson<DsarRequestRead>("/api/grc/privacy/dsar/export", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function downloadDsarDataExport(
  requestId: string
): Promise<{ blob: Blob; filename: string }> {
  const response = await fetch(
    `${getApiBaseUrl()}/api/grc/privacy/dsar/${requestId}/download`,
    {
      method: "GET",
      credentials: "include",
    }
  );
  if (!response.ok) {
    let message = `DSAR download failed (HTTP ${response.status}).`;
    try {
      const data = (await response.json()) as { detail?: string };
      if (typeof data.detail === "string" && data.detail.trim()) {
        message = data.detail;
      }
    } catch {
      // Keep fallback message
    }
    throw new GrcApiError(message, response.status);
  }
  const disposition = response.headers.get("content-disposition") || "";
  const match = disposition.match(/filename="([^"]+)"/i);
  const filename = match?.[1] || `remediatehq-data-export-${requestId.slice(0, 8)}.zip`;
  const blob = await response.blob();
  return { blob, filename };
}

export async function downloadPrivacyConsentReceiptPdf(): Promise<{
  blob: Blob;
  filename: string;
}> {
  const response = await fetch(`${getApiBaseUrl()}/api/grc/privacy/consent/receipt.pdf`, {
    method: "GET",
    credentials: "include",
  });
  if (!response.ok) {
    let message = `Receipt download failed (HTTP ${response.status}).`;
    try {
      const data = (await response.json()) as { detail?: string };
      if (typeof data.detail === "string" && data.detail.trim()) message = data.detail;
    } catch {
      // Keep fallback message
    }
    throw new GrcApiError(message, response.status);
  }
  const disposition = response.headers.get("content-disposition") || "";
  const match = disposition.match(/filename="([^"]+)"/i);
  const filename = match?.[1] || "remediatehq-privacy-receipt.pdf";
  return { blob: await response.blob(), filename };
}

export function deletePersonalData(payload: {
  confirmation_phrase: string;
  otp_code?: string;
}): Promise<{ status: string; deleted_messages_count: number; message: string }> {
  return requestJson<{ status: string; deleted_messages_count: number; message: string }>(
    "/api/grc/privacy/delete-data",
    { method: "POST", body: JSON.stringify(payload) }
  );
}

export function deleteMyAccount(payload: {
  confirmation_phrase: string;
  otp_code?: string;
}): Promise<{ status: string; message: string }> {
  return requestJson<{ status: string; message: string }>(
    "/api/grc/privacy/delete-account",
    { method: "POST", body: JSON.stringify(payload) }
  );
}

export function fetchAdminDsarQueue(): Promise<AdminDsarQueueResponse> {
  return requestJson<AdminDsarQueueResponse>("/api/grc/admin/dsar");
}

export function decideDsarExportRequest(
  requestId: string,
  payload: { decision: "APPROVE_RELEASE" | "REJECT"; reason?: string }
): Promise<DsarRequestRead> {
  return requestJson<DsarRequestRead>(`/api/grc/admin/dsar/${requestId}/decide`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function toggleUserDpoDesignation(
  userId: string,
  isDpo: boolean
): Promise<UserSummary> {
  return requestJson<UserSummary>(`/api/grc/super-admin/users/${userId}/dpo`, {
    method: "PATCH",
    body: JSON.stringify({ is_dpo: isDpo }),
  });
}

export function fetchMyRoleRequests(): Promise<RoleUpgradeRequestRead[]> {
  return requestJson<RoleUpgradeRequestRead[]>("/api/grc/access-requests/mine");
}

export function submitRoleUpgradeRequest(payload: {
  requested_role: Exclude<UserRole, "USER">;
  justification: string;
}): Promise<RoleUpgradeRequestRead> {
  return requestJson<RoleUpgradeRequestRead>("/api/grc/access-requests", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchAdminRoleRequests(): Promise<RoleUpgradeRequestRead[]> {
  return requestJson<RoleUpgradeRequestRead[]>("/api/grc/admin/access-requests");
}

export function decideRoleUpgradeRequest(
  requestId: string,
  payload: { decision: "APPROVE" | "DECLINE"; decision_note?: string }
): Promise<RoleUpgradeRequestRead> {
  return requestJson<RoleUpgradeRequestRead>(`/api/grc/admin/access-requests/${requestId}/decide`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchNotifications(limit = 30): Promise<NotificationEventRead[]> {
  return requestJson<NotificationEventRead[]>(`/api/grc/notifications?limit=${limit}`);
}

export function emailComplianceReport(payload: {
  type: "evidence_index" | "assurance_report";
  format: "csv" | "pdf";
  owner_id?: string;
  assessment_period?: string;
  status?: string;
  recipient_email?: string;
  note?: string;
}): Promise<{
  filename: string;
  format: "csv" | "pdf";
  recipient_email: string;
  delivery_status: string;
  message: string;
}> {
  return requestJson("/api/grc/reports/email", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
