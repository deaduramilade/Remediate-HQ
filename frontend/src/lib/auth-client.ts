import { getApiBaseUrl } from "@/lib/api-config";
import type {
  AccountSettingsUpdatePayload,
  AdminWorkTimeResponse,
  OAuthInitResponse,
  OtpRequestPayload,
  OtpRequestResponse,
  OtpVerifyPayload,
  PresenceEventType,
  PresenceHeartbeatResponse,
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
    if (typeof data.detail === "string" && data.detail.trim()) {
      return data.detail;
    }
    if (Array.isArray(data.detail) && data.detail.length > 0) {
      const first = data.detail[0] as { msg?: string };
      if (first?.msg) return first.msg;
    }
    if (typeof data.message === "string" && data.message.trim()) {
      return data.message;
    }
  } catch {
    // Fallback to HTTP status text below
  }
  return `Authentication service returned HTTP ${response.status}.`;
}

export async function requestEmailOtp(
  payload: OtpRequestPayload
): Promise<OtpRequestResponse> {
  const response = await fetch(`${getApiBaseUrl()}/api/auth/otp/request`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new AuthApiError(await parseErrorDetail(response), response.status);
  }
  return (await response.json()) as OtpRequestResponse;
}

export async function verifyEmailOtp(
  payload: OtpVerifyPayload
): Promise<SessionInfoResponse> {
  const response = await fetch(`${getApiBaseUrl()}/api/auth/otp/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new AuthApiError(await parseErrorDetail(response), response.status);
  }
  return (await response.json()) as SessionInfoResponse;
}

export function getOAuthStartUrl(
  provider: "google" | "microsoft",
  turnstileToken: string
): string {
  return `${getApiBaseUrl()}/api/auth/oauth/${provider}?turnstile_token=${encodeURIComponent(
    turnstileToken
  )}`;
}

export async function initiateOAuthFlow(
  provider: "google" | "microsoft",
  turnstileToken: string
): Promise<OAuthInitResponse> {
  const url = `${getOAuthStartUrl(provider, turnstileToken)}&mode=json`;
  const response = await fetch(url, {
    method: "GET",
    headers: { Accept: "application/json" },
    credentials: "include",
  });

  if (!response.ok) {
    throw new AuthApiError(await parseErrorDetail(response), response.status);
  }
  return (await response.json()) as OAuthInitResponse;
}

export async function fetchCurrentSession(): Promise<SessionInfoResponse | null> {
  try {
    const response = await fetch(`${getApiBaseUrl()}/api/auth/session`, {
      method: "GET",
      credentials: "include",
    });

    if (response.status === 401) {
      return null;
    }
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

export async function resumeLockedSession(
  turnstileToken: string
): Promise<SessionInfoResponse> {
  const payload: ResumeSessionPayload = { turnstile_token: turnstileToken };
  const response = await fetch(`${getApiBaseUrl()}/api/auth/session/resume`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new AuthApiError(await parseErrorDetail(response), response.status);
  }
  return (await response.json()) as SessionInfoResponse;
}

export async function updateAccountSettings(
  payload: AccountSettingsUpdatePayload
): Promise<SessionInfoResponse> {
  const response = await fetch(`${getApiBaseUrl()}/api/auth/me`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new AuthApiError(await parseErrorDetail(response), response.status);
  }
  return (await response.json()) as SessionInfoResponse;
}

export async function fetchMyLoginSessions(): Promise<UserSessionSummaryRead[]> {
  const response = await fetch(`${getApiBaseUrl()}/api/auth/sessions`, {
    method: "GET",
    credentials: "include",
  });

  if (!response.ok) {
    throw new AuthApiError(await parseErrorDetail(response), response.status);
  }
  return (await response.json()) as UserSessionSummaryRead[];
}

export async function revokeMyLoginSession(
  sessionId: string
): Promise<UserSessionSummaryRead> {
  const response = await fetch(`${getApiBaseUrl()}/api/auth/sessions/${sessionId}`, {
    method: "DELETE",
    credentials: "include",
  });

  if (!response.ok) {
    throw new AuthApiError(await parseErrorDetail(response), response.status);
  }
  return (await response.json()) as UserSessionSummaryRead;
}

export async function sendPresenceHeartbeat(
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
    payload.client_elapsed_seconds = Math.max(
      0,
      Math.min(300, Math.floor(options.clientElapsedSeconds))
    );
  }

  const response = await fetch(`${getApiBaseUrl()}/api/auth/presence/heartbeat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    keepalive: Boolean(options?.keepalive),
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new AuthApiError(await parseErrorDetail(response), response.status);
  }
  return (await response.json()) as PresenceHeartbeatResponse;
}

export function flushPresenceKeepalive(payload: {
  currentRoute: string;
  currentActivity?: string;
  eventType: "away_flush" | "tab_close";
  clientElapsedSeconds: number;
}): void {
  const boundedSeconds = Math.max(
    0,
    Math.min(300, Math.floor(payload.clientElapsedSeconds))
  );
  const body = JSON.stringify({
    current_route: payload.currentRoute,
    current_activity: payload.currentActivity,
    event_type: payload.eventType,
    client_elapsed_seconds: boundedSeconds,
  });

  try {
    void fetch(`${getApiBaseUrl()}/api/auth/presence/heartbeat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      keepalive: true,
      body,
    }).catch(() => {});
  } catch {
    // Ignore unload transport failures cleanly
  }
}

export async function fetchAdminWorkTime(): Promise<AdminWorkTimeResponse> {
  const response = await fetch(`${getApiBaseUrl()}/api/auth/account/work-time`, {
    method: "GET",
    credentials: "include",
  });

  if (!response.ok) {
    throw new AuthApiError(await parseErrorDetail(response), response.status);
  }
  return (await response.json()) as AdminWorkTimeResponse;
}
