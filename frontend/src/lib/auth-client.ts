import { getApiBaseUrl } from "@/lib/api-config";
import type {
  AccountSettingsUpdatePayload,
  AdminWorkTimeResponse,
  OtpRequestPayload,
  OtpRequestResponse,
  OtpVerifyPayload,
  PasskeyCredentialRead,
  PasskeyOptionsResponse,
  PresenceEventType,
  PresenceHeartbeatResponse,
  RecoveryCodesGeneratedResponse,
  RecoveryCodeStatusResponse,
  ResumeSessionPayload,
  SessionInfoResponse,
  UserSessionSummaryRead,
} from "@/types/grc";

export class AuthApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "AuthApiError";
    this.status = status;
  }
}

async function parseErrorDetail(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { detail?: unknown; message?: unknown };
    if (typeof data.detail === "string" && data.detail.trim()) return data.detail;
    if (Array.isArray(data.detail) && data.detail.length > 0) {
      const first = data.detail[0] as { msg?: string };
      if (first?.msg) return first.msg;
    }
    if (typeof data.message === "string" && data.message.trim()) return data.message;
  } catch {
    // Fallback to HTTP status message below
  }
  return `Authentication service returned HTTP ${response.status}.`;
}

async function requestAuthJson<T>(
  path: string,
  options?: { method?: string; body?: unknown; keepalive?: boolean }
): Promise<T> {
  const hasBody = options?.body !== undefined;
  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    method: options?.method ?? "GET",
    headers: hasBody ? { "Content-Type": "application/json" } : undefined,
    credentials: "include",
    keepalive: options?.keepalive,
    body: hasBody ? JSON.stringify(options.body) : undefined,
  });
  if (!response.ok) {
    throw new AuthApiError(await parseErrorDetail(response), response.status);
  }
  return (await response.json()) as T;
}

export function requestEmailOtp(payload: OtpRequestPayload): Promise<OtpRequestResponse> {
  return requestAuthJson<OtpRequestResponse>("/api/auth/otp/request", { method: "POST", body: payload });
}

export function verifyEmailOtp(payload: OtpVerifyPayload): Promise<SessionInfoResponse> {
  return requestAuthJson<SessionInfoResponse>("/api/auth/otp/verify", { method: "POST", body: payload });
}

export function fetchMyPasskeys(): Promise<PasskeyCredentialRead[]> {
  return requestAuthJson<PasskeyCredentialRead[]>("/api/auth/passkeys");
}

export function requestPasskeyRegistrationOptions(deviceName?: string): Promise<PasskeyOptionsResponse> {
  return requestAuthJson<PasskeyOptionsResponse>("/api/auth/passkey/register/options", {
    method: "POST",
    body: { device_name: deviceName },
  });
}

export function verifyPasskeyRegistration(payload: {
  challenge_id: string;
  credential_id: string;
  client_data_json: string;
  attestation_object: string;
  device_name?: string;
  transports?: string[];
}): Promise<PasskeyCredentialRead> {
  return requestAuthJson<PasskeyCredentialRead>("/api/auth/passkey/register/verify", {
    method: "POST",
    body: payload,
  });
}

export async function deleteMyPasskey(passkeyId: string): Promise<void> {
  const response = await fetch(`${getApiBaseUrl()}/api/auth/passkeys/${encodeURIComponent(passkeyId)}`, {
    method: "DELETE",
    credentials: "include",
  });
  if (!response.ok) {
    throw new AuthApiError(await parseErrorDetail(response), response.status);
  }
}

export function requestPasskeyLoginOptions(payload: {
  turnstile_token: string;
  email?: string;
}): Promise<PasskeyOptionsResponse> {
  return requestAuthJson<PasskeyOptionsResponse>("/api/auth/passkey/login/options", {
    method: "POST",
    body: payload,
  });
}

export function verifyPasskeyLogin(payload: {
  challenge_id: string;
  credential_id: string;
  client_data_json: string;
  authenticator_data: string;
  signature: string;
  user_handle?: string;
}): Promise<SessionInfoResponse> {
  return requestAuthJson<SessionInfoResponse>("/api/auth/passkey/login/verify", {
    method: "POST",
    body: payload,
  });
}

export async function fetchCurrentSession(): Promise<SessionInfoResponse | null> {
  try {
    const response = await fetch(`${getApiBaseUrl()}/api/auth/session`, {
      method: "GET",
      credentials: "include",
    });
    if (response.status === 401) return null;
    if (!response.ok) {
      throw new AuthApiError(await parseErrorDetail(response), response.status);
    }
    return (await response.json()) as SessionInfoResponse;
  } catch (err) {
    if (err instanceof AuthApiError) throw err;
    return null;
  }
}

export async function logoutCurrentSession(): Promise<void> {
  const response = await fetch(`${getApiBaseUrl()}/api/auth/logout`, {
    method: "POST",
    credentials: "include",
  });
  if (!response.ok && response.status !== 401) {
    throw new AuthApiError(await parseErrorDetail(response), response.status);
  }
}

export function resumeLockedSession(turnstileToken: string): Promise<SessionInfoResponse> {
  const payload: ResumeSessionPayload = { turnstile_token: turnstileToken };
  return requestAuthJson<SessionInfoResponse>("/api/auth/session/resume", {
    method: "POST",
    body: payload,
  });
}

export function updateAccountSettings(
  payload: AccountSettingsUpdatePayload
): Promise<SessionInfoResponse> {
  return requestAuthJson<SessionInfoResponse>("/api/auth/me", { method: "PATCH", body: payload });
}

export function fetchMyLoginSessions(): Promise<UserSessionSummaryRead[]> {
  return requestAuthJson<UserSessionSummaryRead[]>("/api/auth/sessions");
}

export function revokeMyLoginSession(sessionId: string): Promise<UserSessionSummaryRead> {
  return requestAuthJson<UserSessionSummaryRead>(
    `/api/auth/sessions/${encodeURIComponent(sessionId)}`,
    { method: "DELETE" }
  );
}

export function sendPresenceHeartbeat(
  currentRoute: string,
  currentActivity?: string,
  options?: {
    eventType?: PresenceEventType;
    clientElapsedSeconds?: number;
    keepalive?: boolean;
  }
): Promise<PresenceHeartbeatResponse> {
  const payload: Record<string, unknown> = {
    current_route: currentRoute,
    current_activity: currentActivity,
    event_type: options?.eventType ?? "heartbeat",
  };
  if (typeof options?.clientElapsedSeconds === "number" && Number.isFinite(options.clientElapsedSeconds)) {
    payload.client_elapsed_seconds = Math.max(0, Math.min(300, Math.floor(options.clientElapsedSeconds)));
  }
  return requestAuthJson<PresenceHeartbeatResponse>("/api/auth/presence/heartbeat", {
    method: "POST",
    body: payload,
    keepalive: Boolean(options?.keepalive),
  });
}

export function flushPresenceKeepalive(payload: {
  currentRoute: string;
  currentActivity?: string;
  eventType: "away_flush" | "tab_close";
  clientElapsedSeconds: number;
}): void {
  const boundedSeconds = Math.max(0, Math.min(300, Math.floor(payload.clientElapsedSeconds)));
  try {
    void fetch(`${getApiBaseUrl()}/api/auth/presence/heartbeat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      keepalive: true,
      body: JSON.stringify({
        current_route: payload.currentRoute,
        current_activity: payload.currentActivity,
        event_type: payload.eventType,
        client_elapsed_seconds: boundedSeconds,
      }),
    }).catch(() => {});
  } catch {
    // Ignore unload transport failures cleanly
  }
}

export function fetchAdminWorkTime(): Promise<AdminWorkTimeResponse> {
  return requestAuthJson<AdminWorkTimeResponse>("/api/auth/account/work-time");
}

export function fetchRecoveryCodeStatus(): Promise<RecoveryCodeStatusResponse> {
  return requestAuthJson<RecoveryCodeStatusResponse>("/api/auth/recovery-codes/status");
}

export function regenerateRecoveryCodes(): Promise<RecoveryCodesGeneratedResponse> {
  return requestAuthJson<RecoveryCodesGeneratedResponse>("/api/auth/recovery-codes/regenerate", {
    method: "POST",
  });
}

export function verifyRecoveryStepUpCode(
  recoveryCode: string,
  turnstileToken?: string
): Promise<SessionInfoResponse> {
  return requestAuthJson<SessionInfoResponse>("/api/auth/recovery/verify-code", {
    method: "POST",
    body: { recovery_code: recoveryCode, turnstile_token: turnstileToken || undefined },
  });
}

export function requestRecoveryBreakglass(reason?: string): Promise<{
  request_id?: string;
  status: string;
  notified_super_admins: number;
  message: string;
}> {
  return requestAuthJson("/api/auth/recovery/request-breakglass", {
    method: "POST",
    body: { reason: reason?.trim() || undefined },
  });
}
