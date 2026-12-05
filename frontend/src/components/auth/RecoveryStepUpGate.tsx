"use client";

import React, { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Loader2,
  LogOut,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { TurnstileGate } from "@/components/auth/TurnstileGate";
import {
  AuthApiError,
  requestRecoveryBreakglass,
  verifyRecoveryStepUpCode,
} from "@/lib/auth-client";
import type { SessionInfoResponse } from "@/types/grc";

interface RecoveryStepUpGateProps {
  session: SessionInfoResponse;
  onVerified: (updated: SessionInfoResponse) => void;
  onCompromiseLocked: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function RecoveryStepUpGate({
  session,
  onVerified,
  onCompromiseLocked,
  onSignOut,
}: RecoveryStepUpGateProps) {
  const [recoveryCode, setRecoveryCode] = useState("");
  const [breakglassReason, setBreakglassReason] = useState("");
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [resetSignal, setResetSignal] = useState(0);
  const [verifying, setVerifying] = useState(false);
  const [requestingBreakglass, setRequestingBreakglass] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [breakglassNotice, setBreakglassNotice] = useState<string | null>(null);

  const failedAttempts = session.recovery_failed_attempts ?? 0;
  const maxAttempts = session.recovery_max_attempts ?? 5;
  const remainingAttempts = Math.max(0, maxAttempts - failedAttempts);

  async function handleVerify(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const cleaned = recoveryCode.trim();
    if (!cleaned || verifying) return;
    setVerifying(true);
    setErrorMessage(null);
    try {
      const updated = await verifyRecoveryStepUpCode(
        cleaned,
        turnstileToken || undefined
      );
      setRecoveryCode("");
      setTurnstileToken(null);
      setResetSignal((prev) => prev + 1);
      onVerified(updated);
    } catch (err) {
      setTurnstileToken(null);
      setResetSignal((prev) => prev + 1);
      if (err instanceof AuthApiError && err.status === 423) {
        setErrorMessage(err.message);
        await onCompromiseLocked();
      } else {
        setErrorMessage(
          err instanceof AuthApiError
            ? err.message
            : "Recovery code verification failed."
        );
      }
    } finally {
      setVerifying(false);
    }
  }

  async function handleRequestBreakglass() {
    if (requestingBreakglass) return;
    setRequestingBreakglass(true);
    setErrorMessage(null);
    setBreakglassNotice(null);
    try {
      const res = await requestRecoveryBreakglass(breakglassReason);
      setBreakglassNotice(res.message);
      setBreakglassReason("");
    } catch (err) {
      setErrorMessage(
        err instanceof AuthApiError
          ? err.message
          : "Failed to notify Super-Admins for break-glass approval."
      );
    } finally {
      setRequestingBreakglass(false);
    }
  }

  async function handleSignOutClick() {
    setSigningOut(true);
    try {
      await onSignOut();
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="mx-auto my-6 w-full max-w-lg rounded-2xl border border-amber-500/40 bg-white/95 p-5 shadow-xl backdrop-blur-xl sm:p-6 dark:border-amber-500/30 dark:bg-[#0D1017]/90">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-amber-800 dark:text-amber-300">
          <ShieldAlert className="h-3.5 w-3.5" />
          RESTRICTED RECOVERY · LAYER 2 VERIFICATION
        </span>
        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
          2h Strict Cap · {remainingAttempts}/{maxAttempts} tries left
        </span>
      </div>

      <h1 className="mt-3 text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
        Secondary Verification Required
      </h1>
      <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
        Your account (<span className="font-mono">{session.user.email}</span>) has hardware
        Passkeys enrolled, but you signed in via Email OTP. To block inbox-takeover and bot
        downgrade attacks, enter one of your{" "}
        <strong className="text-slate-800 dark:text-slate-200">
          single-use cryptographic recovery codes
        </strong>{" "}
        or a{" "}
        <strong className="text-slate-800 dark:text-slate-200">
          15-minute Super-Admin break-glass voucher
        </strong>
        .
      </p>

      <div className="mt-4 rounded-xl border border-rose-500/25 bg-rose-50/70 p-3 text-[11px] text-rose-800 dark:border-rose-500/20 dark:bg-rose-500/10 dark:text-rose-200">
        <strong>Active Compromise Monitoring:</strong> This session is capped at{" "}
        <span className="font-mono">2 hours</span>, Super-Admins have been alerted, and 5 failed
        attempts or any role-tampering attempt will immediately lock this account.
      </div>

      {errorMessage && (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-50 px-3 py-2.5 text-xs text-rose-800 dark:bg-rose-500/10 dark:text-rose-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {breakglassNotice && (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{breakglassNotice}</span>
        </div>
      )}

      <form onSubmit={handleVerify} className="mt-4 space-y-4">
        <div>
          <label
            htmlFor="rhq-recovery-code"
            className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300"
          >
            Single-Use Recovery Code or Break-Glass Voucher
          </label>
          <div className="relative mt-1.5">
            <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="rhq-recovery-code"
              type="text"
              value={recoveryCode}
              onChange={(e) => setRecoveryCode(e.target.value)}
              placeholder="RHQ-XXXX-XXXX-XXXX-XXXX or RHQ-BG-XXXX-XXXX-XXXX"
              autoComplete="one-time-code"
              className="w-full rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] py-2.5 pl-9 pr-3 font-mono text-xs text-slate-900 uppercase placeholder:normal-case focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-100"
            />
          </div>
        </div>

        <TurnstileGate
          token={turnstileToken}
          onTokenChange={setTurnstileToken}
          resetSignal={resetSignal}
        />

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="submit"
            disabled={verifying || !recoveryCode.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
          >
            {verifying ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ShieldCheck className="h-3.5 w-3.5" />
            )}
            Verify &amp; Enter Monitored Session
          </button>

          <button
            type="button"
            onClick={handleSignOutClick}
            disabled={signingOut}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-200"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </form>

      <div className="mt-5 border-t border-[#E5E7EB] pt-4 dark:border-slate-800">
        <p className="text-[11px] text-slate-600 dark:text-slate-400">
          Lost both your Passkey device <strong>and</strong> your offline recovery codes?
        </p>
        <input
          type="text"
          maxLength={240}
          value={breakglassReason}
          onChange={(e) => setBreakglassReason(e.target.value)}
          placeholder="Optional note for Super-Admin (e.g., replaced laptop / lost phone)"
          className="mt-2 w-full rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-1.5 text-xs text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-100"
        />
        <button
          type="button"
          onClick={handleRequestBreakglass}
          disabled={requestingBreakglass}
          className="mt-2 inline-flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-800 transition hover:bg-amber-500/20 disabled:opacity-50 dark:text-amber-300"
        >
          {requestingBreakglass ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <ShieldAlert className="h-3.5 w-3.5" />
          )}
          Request Dual-Control Super-Admin Break-Glass Voucher
        </button>
      </div>
    </div>
  );
}
