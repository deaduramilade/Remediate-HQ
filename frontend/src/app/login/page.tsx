"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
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
import { OAuthProviderButtons } from "@/components/auth/OAuthProviderButtons";
import { SessionRetentionCard } from "@/components/auth/SessionRetentionCard";
import {
  fetchCurrentSession,
  logoutCurrentSession,
} from "@/lib/auth-client";
import type { SessionInfoResponse } from "@/types/grc";

export default function LoginPage() {
  const [authTab, setAuthTab] = useState<"otp" | "sso">("otp");
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileResetSignal, setTurnstileResetSignal] = useState(0);
  const [activeSession, setActiveSession] = useState<SessionInfoResponse | null>(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [presetEmail, setPresetEmail] = useState("");
  const [presetName, setPresetName] = useState("");

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get("tab");
      if (tabParam === "sso") {
        setAuthTab("sso");
      }
      const personaEmail = (params.get("persona") ?? "").trim().toLowerCase();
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
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  async function handleLogout() {
    setIsLoggingOut(true);
    try {
      await logoutCurrentSession();
      setActiveSession(null);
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
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Active Non-Sliding Session
                  </span>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {activeSession.ttl_policy_hours}h Policy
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
                    <span className="text-slate-500 dark:text-slate-400">Auth Provider</span>
                    <span className="text-right text-slate-800 dark:text-slate-200">
                      {activeSession.auth_provider}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">Expires At (Strict)</span>
                    <span className="text-right text-slate-800 dark:text-slate-200">
                      {new Date(activeSession.expires_at).toLocaleString()}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">Remaining TTL</span>
                    <span className="text-right text-emerald-700 dark:text-emerald-400">
                      {Math.floor(activeSession.remaining_seconds / 3600)}h{" "}
                      {Math.floor((activeSession.remaining_seconds % 3600) / 60)}m
                    </span>
                  </div>
                </div>

                <div className="flex flex-col gap-3 sm:flex-row">
                  <Link
                    href="/dashboard"
                    className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-slate-900 px-5 text-xs font-semibold text-white transition hover:bg-slate-800 sm:text-sm dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
                  >
                    Continue to Dashboard
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <button
                    type="button"
                    disabled={isLoggingOut}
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
                    Sign in or Sign up to RemediateHQ
                  </h1>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600 sm:text-sm dark:text-slate-400">
                    Passwordless Email OTP and Google / Microsoft Entra ID SSO for{" "}
                    <span className="font-mono font-medium text-slate-800 dark:text-slate-200">
                      PayBridge NG
                    </span>
                    .
                  </p>
                </div>

                {/* Auth Method Switcher */}
                <div
                  role="tablist"
                  aria-label="Authentication method"
                  className="grid grid-cols-1 gap-1.5 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-1.5 min-[420px]:grid-cols-2 dark:border-slate-800 dark:bg-obsidian-950"
                >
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
                    Passwordless Email OTP
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={authTab === "sso"}
                    onClick={() => setAuthTab("sso")}
                    className={`min-h-10 rounded-lg px-3 py-2 text-center text-xs font-semibold leading-tight transition sm:text-sm ${
                      authTab === "sso"
                        ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200/80 dark:bg-obsidian-850 dark:text-slate-50 dark:ring-slate-700/80"
                        : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                    }`}
                  >
                    Google &amp; Microsoft SSO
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
                      onAuthenticated={(session) => setActiveSession(session)}
                      initialEmail={presetEmail}
                      initialFullName={presetName}
                    />
                  ) : (
                    <OAuthProviderButtons turnstileToken={turnstileToken} />
                  )}
                </div>

                {/* Strictly Necessary Cookie & Legal Disclosure */}
                <p className="border-t border-[#E5E7EB] pt-3.5 text-[11px] leading-relaxed text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  Strictly necessary security cookies only (
                  <span className="font-mono">rhq_session</span>,{" "}
                  <span className="font-mono">rhq_oauth_state</span>, Cloudflare Turnstile). Do not
                  upload real PII, BVN, or NIN. By signing in, you acknowledge our{" "}
                  <Link
                    href="/privacy"
                    className="font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                  >
                    Privacy Notice
                  </Link>
                  ,{" "}
                  <Link
                    href="/cookies"
                    className="font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                  >
                    Cookie Notice
                  </Link>
                  , and{" "}
                  <Link
                    href="/terms"
                    className="font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                  >
                    Terms of Use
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
