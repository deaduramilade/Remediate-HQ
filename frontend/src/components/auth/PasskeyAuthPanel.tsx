"use client";

import React, { useEffect, useState } from "react";
import { AlertCircle, Fingerprint, KeyRound, Loader2 } from "lucide-react";
import {
  authenticateBrowserPasskey,
  formatWebAuthnError,
  isWebAuthnSupported,
} from "@/lib/webauthn-client";
import type { SessionInfoResponse } from "@/types/grc";

interface PasskeyAuthPanelProps {
  turnstileToken: string | null;
  initialEmail?: string;
  onAuthenticated: (session: SessionInfoResponse) => void;
  onRequireTurnstileReset?: () => void;
}

export function PasskeyAuthPanel({
  turnstileToken,
  initialEmail,
  onAuthenticated,
  onRequireTurnstileReset,
}: PasskeyAuthPanelProps) {
  const [email, setEmail] = useState(initialEmail ?? "");
  const [supported, setSupported] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSupported(isWebAuthnSupported());
  }, []);

  useEffect(() => {
    if (initialEmail) {
      setEmail(initialEmail);
    }
  }, [initialEmail]);

  async function handlePasskeySignIn(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!turnstileToken) {
      setError("Complete the Cloudflare Turnstile verification first.");
      return;
    }
    if (!supported) {
      setError("This browser does not support FIDO2 passkeys. Use Email OTP instead.");
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const session = await authenticateBrowserPasskey({
        turnstileToken,
        email: email.trim() || undefined,
      });
      onAuthenticated(session);
    } catch (err) {
      setError(formatWebAuthnError(err));
      onRequireTurnstileReset?.();
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handlePasskeySignIn} className="space-y-4">
      <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-3.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-obsidian-950 dark:text-slate-300">
        <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
          <Fingerprint className="h-4 w-4 text-emerald-500" />
          Device Passkey Sign-In
        </div>
        <p className="mt-1 leading-relaxed">
          Use a passkey saved in your{" "}
          <span className="font-medium text-slate-800 dark:text-slate-200">Account Settings</span>{" "}
          (Windows Hello, Touch ID, Face ID, or Android Passkey). First-time users use{" "}
          <strong>Sign Up &amp; Account recovery</strong> first, then enroll a passkey.
        </p>
      </div>

      <label className="block space-y-1.5 text-xs">
        <span className="font-medium text-slate-700 dark:text-slate-300">
          Work Email <span className="font-normal text-slate-400">(optional for discoverable passkeys)</span>
        </span>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="adaeze.okafor@paybridge.ng"
          autoComplete="username webauthn"
          className="h-10 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-100"
        />
      </label>

      {!supported && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>WebAuthn passkeys are unavailable in this browser. Switch to Email OTP.</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-50 p-3 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <button
        type="submit"
        disabled={loading || !supported || !turnstileToken}
        className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
      >
        {loading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Verifying Passkey...
          </>
        ) : (
          <>
            <KeyRound className="h-4 w-4" />
            Sign In with Passkey
          </>
        )}
      </button>
    </form>
  );
}
