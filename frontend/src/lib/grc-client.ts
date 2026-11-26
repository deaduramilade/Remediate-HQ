import { getApiBaseUrl } from "@/lib/api-config";
import type {
  ActiveSessionRead,
  AttachmentDownloadResponse,
  AuditLogRead,
  ControlDetail,
  ControlDomain,
  ControlTestRead,
  DashboardSummaryResponse,
  EvidenceItemRead,
  FindingRead,
  FindingSeverity,
  GovernanceStatusResponse,
  RoleElevationResult,
  SubmissionType,
  TestExecutionResult,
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
    throw await toApiError(response);
  }

  return (await response.json()) as T;
}

async function toApiError(response: Response): Promise<GrcApiError> {
  let message = `GRC API returned HTTP ${response.status}.`;
  if (response.status === 401) {
    message = "Your session has expired or is invalid. Please sign in again.";
  }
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
  return new GrcApiError(message, response.status);
}

/** POST multipart/form-data; the browser sets the boundary, so no Content-Type header is sent. */
async function requestMultipart<T>(path: string, form: FormData): Promise<T> {
  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    method: "POST",
    credentials: "include",
    body: form,
  });
  if (!response.ok) {
    throw await toApiError(response);
  }
  return (await response.json()) as T;
}

function saveBlob(blob: Blob, filename: string): void {
  const objectUrl = window.URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.URL.revokeObjectURL(objectUrl);
}

async function downloadBinary(path: string, fallbackName: string): Promise<{ filename: string }> {
  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    method: "GET",
    credentials: "include",
  });
  if (!response.ok) {
    throw await toApiError(response);
  }
  const blob = await response.blob();
  const disposition = response.headers.get("content-disposition") || "";
  const match = disposition.match(/filename="([^"]+)"/);
  const filename = match?.[1] || fallbackName;
  saveBlob(blob, filename);
  return { filename };
}

/** Read a File as raw base64 (no data: prefix) for the JSON intake endpoint. */
export function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Unable to read the selected file."));
    reader.onload = () => {
      const result = String(reader.result ?? "");
      resolve(result.slice(result.indexOf(",") + 1));
    };
    reader.readAsDataURL(file);
  });
}

export function submitEvidenceFile(
  evidenceId: string,
  payload: {
    file: File;
    submission_type: SubmissionType;
    entry_notes?: string;
    external_link?: string;
  }
): Promise<EvidenceItemRead> {
  const form = new FormData();
  form.append("file", payload.file);
  form.append("submission_type", payload.submission_type);
  if (payload.entry_notes) form.append("entry_notes", payload.entry_notes);
  if (payload.external_link) form.append("external_link", payload.external_link);
  return requestMultipart<EvidenceItemRead>(
    `/api/grc/evidence/${evidenceId}/submissions/upload`,
    form
  );
}

export function submitRemediationFile(
  findingId: string,
  payload: { file: File; remediation_notes: string; remediation_link?: string }
): Promise<FindingRead> {
  const form = new FormData();
  form.append("file", payload.file);
  form.append("remediation_notes", payload.remediation_notes);
  if (payload.remediation_link) form.append("remediation_link", payload.remediation_link);
  return requestMultipart<FindingRead>(`/api/grc/findings/${findingId}/remediate/upload`, form);
}

/** Authorize, then fetch the real file bytes and have the browser save them. */
export function downloadProtectedAttachment(
  evidenceId: string,
  versionNumber: number,
  fallbackName: string
): Promise<{ filename: string }> {
  return downloadBinary(
    `/api/grc/evidence/${evidenceId}/versions/${versionNumber}/artifact`,
    fallbackName
  );
}

export function downloadRemediationAttachment(
  findingId: string,
  fallbackName: string
): Promise<{ filename: string }> {
  return downloadBinary(`/api/grc/findings/${findingId}/remediation/artifact`, fallbackName);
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

export function submitMultimodalIntake(payload: {
  control_id: string;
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
  }
): Promise<EvidenceItemRead> {
  return requestJson<EvidenceItemRead>(`/api/grc/evidence/${evidenceId}/submissions`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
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

