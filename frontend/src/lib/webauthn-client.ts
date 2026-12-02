import {
  AuthApiError,
  requestPasskeyLoginOptions,
  requestPasskeyRegistrationOptions,
  verifyPasskeyLogin,
  verifyPasskeyRegistration,
} from "@/lib/auth-client";
import type { PasskeyCredentialRead, SessionInfoResponse } from "@/types/grc";

export function isWebAuthnSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.PublicKeyCredential !== "undefined" &&
    typeof navigator !== "undefined" &&
    Boolean(navigator.credentials)
  );
}

function bufferToBase64Url(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBuffer(value: string): ArrayBuffer {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const pad = (4 - (base64.length % 4)) % 4;
  const binary = atob(base64 + "=".repeat(pad));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export function formatWebAuthnError(err: unknown): string {
  if (err instanceof AuthApiError) {
    return err.message;
  }
  if (err instanceof DOMException) {
    const rawDetail = err.message ? ` (${err.name}: ${err.message})` : ` (${err.name})`;
    if (err.name === "NotAllowedError") {
      return `Passkey request rejected by device/browser${rawDetail}. Ensure HTTPS is active and Windows Hello / Touch ID / Face ID PIN is enabled.`;
    }
    if (err.name === "InvalidStateError") {
      return `This passkey is already registered on your account${rawDetail}.`;
    }
    if (err.name === "SecurityError") {
      return `Passkey security check failed${rawDetail}. Ensure you are on https:// and WEBAUTHN_RP_ID matches this domain.`;
    }
    if (err.name === "NotSupportedError") {
      return `Device or browser passkey support error${rawDetail}.`;
    }
    return `Passkey error${rawDetail}.`;
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return `Passkey error: ${String(err)}`;
}

export async function registerBrowserPasskey(
  deviceName?: string
): Promise<PasskeyCredentialRead> {
  if (typeof window !== "undefined" && !window.isSecureContext) {
    throw new Error(
      `Passkeys require a secure HTTPS connection (current origin: ${window.location.origin}). Open the site over https:// and verify SSL is active.`
    );
  }
  if (!isWebAuthnSupported()) {
    throw new Error("Passkeys are not supported in this browser.");
  }

  const options = await requestPasskeyRegistrationOptions(deviceName);
  const pk = options.public_key as Record<string, unknown>;
  const rpObj = (pk.rp as Record<string, unknown> | undefined) ?? {};
  const rpId = typeof rpObj.id === "string" ? rpObj.id : "";
  if (
    typeof window !== "undefined" &&
    rpId &&
    window.location.hostname !== rpId &&
    !window.location.hostname.endsWith(`.${rpId}`)
  ) {
    throw new Error(
      `Passkey domain mismatch: backend WEBAUTHN_RP_ID is "${rpId}", but you are visiting "${window.location.hostname}". Update WEBAUTHN_RP_ID on Railway.`
    );
  }
  const userObj = pk.user as Record<string, unknown>;
  const excludeList = (pk.excludeCredentials as Array<Record<string, unknown>> | undefined) ?? [];

  const creationOptions: PublicKeyCredentialCreationOptions & { hints?: string[] } = {
    challenge: base64UrlToBuffer(String(pk.challenge)),
    rp: pk.rp as PublicKeyCredentialRpEntity,
    user: {
      id: base64UrlToBuffer(String(userObj.id)),
      name: String(userObj.name),
      displayName: String(userObj.displayName),
    },
    pubKeyCredParams: pk.pubKeyCredParams as PublicKeyCredentialParameters[],
    timeout: typeof pk.timeout === "number" ? pk.timeout : 60000,
    attestation: (pk.attestation as AttestationConveyancePreference) ?? "none",
    authenticatorSelection: {
      authenticatorAttachment: "platform",
      residentKey: "required",
      requireResidentKey: true,
      userVerification: "required",
      ...((pk.authenticatorSelection as AuthenticatorSelectionCriteria | undefined) ?? {}),
    },
    hints: Array.isArray(pk.hints) ? (pk.hints as string[]) : ["client-device"],
    excludeCredentials: excludeList.map((cred) => ({
      type: "public-key" as const,
      id: base64UrlToBuffer(String(cred.id)),
      transports: Array.isArray(cred.transports)
        ? (cred.transports as AuthenticatorTransport[])
        : ["internal"],
    })),
  };

  const credential = (await navigator.credentials.create({
    publicKey: creationOptions,
  })) as PublicKeyCredential | null;

  if (!credential) {
    throw new Error("Passkey creation was canceled.");
  }

  const attestation = credential.response as AuthenticatorAttestationResponse;
  const rawTransports =
    typeof attestation.getTransports === "function"
      ? attestation.getTransports()
      : [];
  const transports = rawTransports.length > 0 ? rawTransports : ["internal"];

  return verifyPasskeyRegistration({
    challenge_id: options.challenge_id,
    credential_id: bufferToBase64Url(credential.rawId),
    client_data_json: bufferToBase64Url(attestation.clientDataJSON),
    attestation_object: bufferToBase64Url(attestation.attestationObject),
    device_name: deviceName?.trim() || undefined,
    transports,
  });
}

export async function authenticateBrowserPasskey(params: {
  turnstileToken: string;
  email?: string;
}): Promise<SessionInfoResponse> {
  if (!isWebAuthnSupported()) {
    throw new Error("Passkeys are not supported in this browser. Sign in with Email OTP.");
  }

  const options = await requestPasskeyLoginOptions({
    turnstile_token: params.turnstileToken,
    email: params.email?.trim() || undefined,
  });

  const pk = options.public_key as Record<string, unknown>;
  const allowList = (pk.allowCredentials as Array<Record<string, unknown>> | undefined) ?? [];

  const requestOptions: PublicKeyCredentialRequestOptions & { hints?: string[] } = {
    challenge: base64UrlToBuffer(String(pk.challenge)),
    rpId: typeof pk.rpId === "string" ? pk.rpId : undefined,
    timeout: typeof pk.timeout === "number" ? pk.timeout : 60000,
    userVerification:
      (pk.userVerification as UserVerificationRequirement) ?? "required",
    hints: Array.isArray(pk.hints) ? (pk.hints as string[]) : ["client-device"],
    allowCredentials: allowList.map((cred) => ({
      type: "public-key" as const,
      id: base64UrlToBuffer(String(cred.id)),
      transports: Array.isArray(cred.transports)
        ? (cred.transports as AuthenticatorTransport[])
        : ["internal"],
    })),
  };

  const assertion = (await navigator.credentials.get({
    publicKey: requestOptions,
  })) as PublicKeyCredential | null;

  if (!assertion) {
    throw new Error("Passkey sign-in was canceled.");
  }

  const response = assertion.response as AuthenticatorAssertionResponse;
  return verifyPasskeyLogin({
    challenge_id: options.challenge_id,
    credential_id: bufferToBase64Url(assertion.rawId),
    client_data_json: bufferToBase64Url(response.clientDataJSON),
    authenticator_data: bufferToBase64Url(response.authenticatorData),
    signature: bufferToBase64Url(response.signature),
    user_handle: response.userHandle ? bufferToBase64Url(response.userHandle) : undefined,
  });
}
