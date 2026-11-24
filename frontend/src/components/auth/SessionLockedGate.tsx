"use client";

import React, { useState } from "react";
import { AlertCircle, Clock, Loader2, Lock, LogOut, ShieldCheck } from "lucide-react";
import { TurnstileGate } from "@/components/auth/TurnstileGate";
import { AuthApiError } from "@/lib/auth-client";
import type { SessionInfoResponse } from "@/types/grc";

interface SessionLockedGateProps {
  session: SessionInfoResponse;
  absoluteRemainingSeconds: number;
  onResume: (turnstileToken: string) => Promise<SessionInfoResponse>;
  onSessionExpired: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

function formatAbsoluteCap(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  return `${hrs}h ${mins}m left of`;
}

export function SessionLockedGate({
  session,
  absoluteRemainingSeconds,
  onResume,
  onSessionExpired,
  onSignOut,
}: SessionLockedGateProps) {
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [resetSignal, setResetSignal] = useState(0);
  const [isResuming, setIsResuming] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isPrivileged =
    session.user.role === "ADMIN" || session.user.role === "SUPER_ADMIN";
  const lockMinutes = session.lock_policy_minutes || (isPrivileged ? 30 : 20);
  const roleTierLabel = isPrivileged ? "Admin / Super-Admin" : "Standard User";

  async function handleResume() {
    if (!turnstileToken || isResuming) return;
    setIsResuming(true);
    setErrorMessage(null);
    try {
      await onResume(turnstileToken);
      setTurnstileToken(null);
      setResetSignal((prev) => prev + 1);
    } catch (err) {
      if (err instanceof AuthApiError && err.status === 401) {
        await onSessionExpired();
        return;
      }
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Cloudflare verification failed. Please retry the Turnstile check."
      );
      setResetSignal((prev) => prev + 1);
    } finally {
      setIsResuming(false);
    }
  }

  async function handleSignOutClick() {
    setIsSigningOut(true);
    try {
      await onSignOut();
    } finally {
      setIsSigningOut(false);
    }
  }

  return (
    <div className="mx-auto mt-4 w-full max-w-2xl space-y-5 rounded-2xl border border-amber-500/35 bg-white p-4 shadow-sm sm:mt-8 sm:p-6 dark:border-amber-500/30 dark:bg-obsidian-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/10 px-3 py-1 font-mono text-[11px] font-semibold text-amber-800 dark:text-amber-300">
          <Lock className="h-3.5 w-3.5" />
          423 · Session Locked — Cloudflare Verification Required
        </span>
        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
          {lockMinutes}m {roleTierLabel} Window
        </span>
      </div>

      <div className="space-y-1.5">
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
          Verify via Cloudflare Turnstile to resume your PayBridge NG session
        </h1>
        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
          Your {lockMinutes}-minute active security window elapsed, so protected GRC APIs are
          temporarily paused until this session passes a fresh Cloudflare check. Resuming unlocks
          the same session without extending its {session.ttl_policy_hours}h non-sliding cap.
        </p>
      </div>

      <div className="space-y-2 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-4 font-mono text-xs dark:border-slate-800 dark:bg-obsidian-950">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-slate-500 dark:text-slate-400">Signed-In Identity</span>
          <span className="break-all text-right text-slate-800 dark:text-slate-100">
            {session.user.full_name} ({session.user.email})
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-slate-500 dark:text-slate-400">Role &amp; Session ID</span>
          <span className="text-right text-slate-800 dark:text-slate-200">
            {session.user.role} · {session.session_id.slice(0, 8)}…
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-slate-500 dark:text-slate-400">Lock Policy</span>
          <span className="text-right text-amber-700 dark:text-amber-300">
            {lockMinutes}m ({roleTierLabel})
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-slate-500 dark:text-slate-400">Absolute Non-Sliding Cap</span>
          <span className="inline-flex items-center gap-1.5 text-right text-emerald-700 dark:text-emerald-400">
            <Clock className="h-3.5 w-3.5" />
            {formatAbsoluteCap(absoluteRemainingSeconds)} {session.ttl_policy_hours}h cap
          </span>
        </div>
      </div>

      <TurnstileGate
        token={turnstileToken}
        onTokenChange={setTurnstileToken}
        resetSignal={resetSignal}
      />

      {errorMessage && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-50 p-3 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row">
        <button
          type="button"
          disabled={!turnstileToken || isResuming || isSigningOut}
          onClick={() => void handleResume()}
          className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-slate-900 px-5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
        >
          {isResuming ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <ShieldCheck className="h-4 w-4" />
          )}
          Verify &amp; Resume This Session
        </button>
        <button
          type="button"
          disabled={isResuming || isSigningOut}
          onClick={() => void handleSignOutClick()}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-[#E5E7EB] bg-white px-5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 sm:text-sm dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-200 dark:hover:bg-obsidian-800"
        >
          <LogOut className="h-4 w-4" />
          Sign Out
        </button>
      </div>
    </div>
  );
}
