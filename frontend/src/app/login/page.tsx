"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Lock,
  LogOut,
  ShieldCheck,
} from "lucide-react";
import { RhqLogo } from "@/components/brand/RhqLogo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { AssuranceDisclaimerFooter } from "@/components/compliance/AssuranceDisclaimerFooter";
import { TurnstileGate } from "@/components/auth/TurnstileGate";
import {
  EmailOtpForm,
  PAYBRIDGE_QUICK_PERSONAS,
} from "@/components/auth/EmailOtpForm";
import { PasskeyAuthPanel } from "@/components/auth/PasskeyAuthPanel";
import { SessionRetentionCard } from "@/components/auth/SessionRetentionCard";
import {
  AuthApiError,
  fetchCurrentSession,
  logoutCurrentSession,
  resumeLockedSession,
} from "@/lib/auth-client";
import {
  playSignInCue,
  playSignOutCue,
  playSignUpCue,
  setSoundEnabled,
} from "@/lib/sound-cues";
import type { SessionInfoResponse } from "@/types/grc";

function formatLoginLockCountdown(seconds: number): string {
  if (seconds <= 0) return "LOCKED";
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
}

export default function LoginPage() {
  const [authTab, setAuthTab] = useState<"passkey" | "otp">("passkey");
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileResetSignal, setTurnstileResetSignal] = useState(0);
  const [activeSession, setActiveSession] = useState<SessionInfoResponse | null>(null);
  const [sessionSyncedAtMs, setSessionSyncedAtMs] = useState<number>(() => Date.now());
  const [liveLockSeconds, setLiveLockSeconds] = useState(0);
  const [liveAbsSeconds, setLiveAbsSeconds] = useState(0);
  const [resumeTurnstileToken, setResumeTurnstileToken] = useState<string | null>(null);
  const [resumeResetSignal, setResumeResetSignal] = useState(0);
  const [isResuming, setIsResuming] = useState(false);
  const [resumeError, setResumeError] = useState<string | null>(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [presetEmail, setPresetEmail] = useState("");
  const [presetName, setPresetName] = useState("");

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get("tab");
      const personaEmail = (params.get("persona") ?? "").trim().toLowerCase();
      if (tabParam === "otp" || (personaEmail && tabParam !== "passkey")) {
        setAuthTab("otp");
      } else if (tabParam === "passkey") {
        setAuthTab("passkey");
      }
      if (personaEmail) {
        const matched = PAYBRIDGE_QUICK_PERSONAS.find(
          (p) => p.email.toLowerCase() === personaEmail
        );
        setPresetEmail(matched ? matched.email : personaEmail);
        setPresetName(matched ? matched.fullName : "");
      }
    }

    let mounted = true;
    fetchCurrentSession().then((session) => {
      if (mounted && session) {
        setActiveSession(session);
        setSessionSyncedAtMs(Date.now());
        setLiveLockSeconds(session.is_locked ? 0 : Math.max(0, session.lock_remaining_seconds));
        setLiveAbsSeconds(Math.max(0, session.remaining_seconds));
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!activeSession) return;
    const tick = () => {
      const elapsed = Math.max(0, Math.floor((Date.now() - sessionSyncedAtMs) / 1000));
      setLiveLockSeconds(
        activeSession.is_locked
          ? 0
          : Math.max(0, activeSession.lock_remaining_seconds - elapsed)
      );
      setLiveAbsSeconds(Math.max(0, activeSession.remaining_seconds - elapsed));
    };
    tick();
    const intervalId = window.setInterval(tick, 1000);
    return () => window.clearInterval(intervalId);
  }, [activeSession, sessionSyncedAtMs]);

  const isActiveSessionLocked = Boolean(
    activeSession && (activeSession.is_locked || liveLockSeconds <= 0)
  );

  async function handleResumeSession() {
    if (!resumeTurnstileToken || isResuming) return;
    setIsResuming(true);
    setResumeError(null);
    try {
      const updated = await resumeLockedSession(resumeTurnstileToken);
      setActiveSession(updated);
      setSessionSyncedAtMs(Date.now());
      setLiveLockSeconds(Math.max(0, updated.lock_remaining_seconds));
      setLiveAbsSeconds(Math.max(0, updated.remaining_seconds));
      setResumeTurnstileToken(null);
      setResumeResetSignal((prev) => prev + 1);
    } catch (err) {
      if (err instanceof AuthApiError && err.status === 401) {
        setActiveSession(null);
        setTurnstileResetSignal((prev) => prev + 1);
        return;
      }
      setResumeError(
        err instanceof Error
          ? err.message
          : "Cloudflare Turnstile verification failed. Please try again."
      );
      setResumeResetSignal((prev) => prev + 1);
    } finally {
      setIsResuming(false);
    }
  }

  async function handleLogout() {
    playSignOutCue();
    setIsLoggingOut(true);
    try {
      await logoutCurrentSession();
      setActiveSession(null);
      setResumeError(null);
      setResumeTurnstileToken(null);
      setTurnstileResetSignal((prev) => prev + 1);
    } finally {
      setIsLoggingOut(false);
    }
  }

  return (
    <div className="flex min-h-screen w-full max-w-none flex-col overflow-x-clip bg-[#FAFAFA] text-slate-900 dark:bg-obsidian-950 dark:text-slate-100">
      <header className="sticky top-0 z-20 w-full border-b border-[#E5E7EB] bg-white/85 backdrop-blur-md dark:border-slate-800/80 dark:bg-obsidian-950/85">
        <div className="rhq-container flex h-16 items-center justify-between gap-2 sm:gap-3">
          <Link href="/" className="min-w-0 shrink">
            <RhqLogo />
          </Link>
          <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
            <ThemeToggle />
            <Link
              href="/"
              className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:px-3 dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-200 dark:hover:bg-obsidian-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden min-[380px]:inline">Landing</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="command-grid-bg flex w-full flex-1 items-center py-6 sm:py-10 lg:py-14">
        <div className="rhq-container grid gap-6 sm:gap-8 lg:grid-cols-12 lg:items-start">
          <div className="min-w-0 lg:col-span-7">
            {activeSession ? (
              <div className="space-y-5 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-sm sm:p-6 md:p-8 dark:border-slate-800 dark:bg-obsidian-900">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {isActiveSessionLocked ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/10 px-3 py-1 font-mono text-[11px] font-medium text-amber-800 dark:text-amber-300">
                      <Lock className="h-3.5 w-3.5" />
                      Session Locked · Cloudflare Check Required
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Active Non-Sliding Session
                    </span>
                  )}
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {activeSession.lock_policy_minutes || 20}m Lock · {activeSession.ttl_policy_hours}h Cap
                  </span>
                </div>

                <div>
                  <h1 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-50">
                    Signed in as {activeSession.user.full_name}
                  </h1>
                  <p className="mt-1.5 break-all font-mono text-xs text-slate-600 dark:text-slate-300">
                    {activeSession.user.email} · {activeSession.user.role}
                  </p>
                </div>

                <div className="space-y-2.5 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-4 font-mono text-xs dark:border-slate-800 dark:bg-obsidian-950">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">Provider</span>
                    <span className="text-right text-slate-800 dark:text-slate-200">
                      {activeSession.auth_provider}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">
                      Turnstile Lock ({activeSession.lock_policy_minutes || 20}m)
                    </span>
                    <span
                      className={`text-right font-semibold ${
                        isActiveSessionLocked
                          ? "text-rose-600 dark:text-rose-400"
                          : "text-emerald-700 dark:text-emerald-400"
                      }`}
                    >
                      {formatLoginLockCountdown(liveLockSeconds)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">Strict Expiry</span>
                    <span className="text-right text-slate-800 dark:text-slate-200">
                      {new Date(activeSession.expires_at).toLocaleString()}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">
                      Time Left ({activeSession.ttl_policy_hours}h Cap)
                    </span>
                    <span className="text-right text-emerald-700 dark:text-emerald-400">
                      {Math.floor(liveAbsSeconds / 3600)}h{" "}
                      {Math.floor((liveAbsSeconds % 3600) / 60)}m left
                    </span>
                  </div>
                  {activeSession.auth_email_status && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400">
                        Security Email
                      </span>
                      <span className="text-right text-emerald-700 dark:text-emerald-400">
                        {activeSession.auth_email_status === "sent"
                          ? "Delivered to inbox"
                          : activeSession.auth_email_status === "queued_sandbox"
                            ? "Queued (dev sandbox)"
                            : activeSession.auth_email_status === "skipped_by_preference"
                              ? "Muted by preference"
                              : "Logged only"}
                      </span>
                    </div>
                  )}
                </div>

                {isActiveSessionLocked && (
                  <div className="space-y-3">
                    <TurnstileGate
                      token={resumeTurnstileToken}
                      onTokenChange={setResumeTurnstileToken}
                      resetSignal={resumeResetSignal}
                    />
                    {resumeError && (
                      <div className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-50 p-3 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>{resumeError}</span>
                      </div>
                    )}
                  </div>
                )}

                {activeSession.is_otp_recovery && !isActiveSessionLocked && (
                  <div className="flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-50 p-3.5 text-xs text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      <strong>Device Recovery Login:</strong> You signed in with Email OTP while
                      passkeys exist on this account. Enroll a new permanent passkey if this is
                      your own device, or continue with{" "}
                      <strong>Temporary Single-Session Access</strong> on a borrowed/shared
                      computer.
                    </span>
                  </div>
                )}

                <div className="flex flex-col gap-3 sm:flex-row">
                  {isActiveSessionLocked ? (
                    <button
                      type="button"
                      disabled={!resumeTurnstileToken || isResuming || isLoggingOut}
                      onClick={() => void handleResumeSession()}
                      className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-slate-900 px-5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
                    >
                      {isResuming ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <ShieldCheck className="h-4 w-4" />
                      )}
                      Resume This Session
                    </button>
                  ) : activeSession.user.requires_passkey_enrollment ? (
                    <Link
                      href="/settings?enroll_passkey=1"
                      className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-slate-900 px-5 text-xs font-semibold text-white transition hover:bg-slate-800 sm:text-sm dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
                    >
                      Enroll First Passkey (/settings)
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  ) : activeSession.is_otp_recovery ? (
                    <>
                      <Link
                        href="/settings?enroll_passkey=1"
                        className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
                      >
                        Enroll New Permanent Passkey
                        <ArrowRight className="h-4 w-4" />
                      </Link>
                      <Link
                        href="/dashboard"
                        className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-500/20 dark:text-emerald-300"
                      >
                        Temporary Single-Session Access
                      </Link>
                    </>
                  ) : (
                    <Link
                      href="/dashboard"
                      className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-slate-900 px-5 text-xs font-semibold text-white transition hover:bg-slate-800 sm:text-sm dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
                    >
                      Continue to Dashboard
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  )}
                  <button
                    type="button"
                    disabled={isLoggingOut || isResuming}
                    onClick={handleLogout}
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-[#E5E7EB] bg-white px-5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 sm:text-sm dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-200 dark:hover:bg-obsidian-800"
                  >
                    <LogOut className="h-4 w-4" />
                    Sign Out
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-5 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-sm sm:p-6 md:p-8 dark:border-slate-800 dark:bg-obsidian-900">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Cloudflare Turnstile Gate
                  </span>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    /login
                  </span>
                </div>

                <div>
                  <h1 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-50">
                    Sign in to RemediateHQ
                  </h1>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600 sm:text-sm dark:text-slate-400">
                    Passwordless Email OTP or FIDO2 Passkey for{" "}
                    <span className="font-mono font-medium text-slate-800 dark:text-slate-200">
                      PayBridge NG
                    </span>
                    .
                  </p>
                </div>

                {/* Auth Method Switcher — Passkey primary, Email OTP for new device / recovery */}
                <div
                  role="tablist"
                  aria-label="Authentication method"
                  className="grid grid-cols-1 gap-1.5 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-1.5 min-[420px]:grid-cols-2 dark:border-slate-800 dark:bg-obsidian-950"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={authTab === "passkey"}
                    onClick={() => setAuthTab("passkey")}
                    className={`min-h-10 rounded-lg px-3 py-2 text-center text-xs font-semibold leading-tight transition sm:text-sm ${
                      authTab === "passkey"
                        ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200/80 dark:bg-obsidian-850 dark:text-slate-50 dark:ring-slate-700/80"
                        : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                    }`}
                  >
                    Passkey (FIDO2)
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={authTab === "otp"}
                    onClick={() => setAuthTab("otp")}
                    className={`min-h-10 rounded-lg px-3 py-2 text-center text-xs font-semibold leading-tight transition sm:text-sm ${
                      authTab === "otp"
                        ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200/80 dark:bg-obsidian-850 dark:text-slate-50 dark:ring-slate-700/80"
                        : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                    }`}
                  >
                    Email OTP (New Device / Recovery)
                  </button>
                </div>

                {/* Cloudflare Turnstile Gate */}
                <TurnstileGate
                  token={turnstileToken}
                  onTokenChange={setTurnstileToken}
                  resetSignal={turnstileResetSignal}
                />

                {/* Active Auth Method Form */}
                <div>
                  {authTab === "otp" ? (
                    <EmailOtpForm
                      turnstileToken={turnstileToken}
                      onRequireTurnstileReset={() =>
                        setTurnstileResetSignal((prev) => prev + 1)
                      }
                      onAuthenticated={(session) => {
                        if (typeof session.user.sound_enabled === "boolean") {
                          setSoundEnabled(session.user.sound_enabled);
                        }
                        if (session.auth_event === "sign_up") {
                          playSignUpCue();
                        } else {
                          playSignInCue();
                        }
                        setActiveSession(session);
                        setSessionSyncedAtMs(Date.now());
                        setLiveLockSeconds(
                          session.is_locked ? 0 : Math.max(0, session.lock_remaining_seconds)
                        );
                        setLiveAbsSeconds(Math.max(0, session.remaining_seconds));
                      }}
                      initialEmail={presetEmail}
                      initialFullName={presetName}
                    />
                  ) : (
                    <PasskeyAuthPanel
                      turnstileToken={turnstileToken}
                      initialEmail={presetEmail}
                      onRequireTurnstileReset={() =>
                        setTurnstileResetSignal((prev) => prev + 1)
                      }
                      onAuthenticated={(session) => {
                        if (typeof session.user.sound_enabled === "boolean") {
                          setSoundEnabled(session.user.sound_enabled);
                        }
                        if (session.auth_event === "sign_up") {
                          playSignUpCue();
                        } else {
                          playSignInCue();
                        }
                        setActiveSession(session);
                        setSessionSyncedAtMs(Date.now());
                        setLiveLockSeconds(
                          session.is_locked ? 0 : Math.max(0, session.lock_remaining_seconds)
                        );
                        setLiveAbsSeconds(Math.max(0, session.remaining_seconds));
                      }}
                    />
                  )}
                </div>

                {/* Strictly Necessary Cookie & Legal Disclosure */}
                <p className="border-t border-[#E5E7EB] pt-3.5 text-[11px] leading-relaxed text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  Strictly necessary cookies only (
                  <span className="font-mono">rhq_session</span>, Turnstile). No real PII,
                  BVN, or NIN. See{" "}
                  <Link
                    href="/privacy"
                    className="font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                  >
                    Privacy
                  </Link>
                  ,{" "}
                  <Link
                    href="/cookies"
                    className="font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                  >
                    Cookies
                  </Link>
                  , and{" "}
                  <Link
                    href="/terms"
                    className="font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                  >
                    Terms
                  </Link>
                  .
                </p>
              </div>
            )}
            </div>

            <div className="min-w-0 lg:col-span-5">
              <SessionRetentionCard />
            </div>
        </div>
      </main>

      <AssuranceDisclaimerFooter />
    </div>
  );
}
