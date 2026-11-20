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
import { EmailOtpForm } from "@/components/auth/EmailOtpForm";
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

  useEffect(() => {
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
    <div className="flex min-h-screen flex-col bg-[#FAFAFA] text-slate-900 dark:bg-obsidian-950 dark:text-slate-100">
      <header className="border-b border-[#E5E7EB] bg-white/85 backdrop-blur-md dark:border-slate-800/80 dark:bg-obsidian-950/85">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link href="/">
            <RhqLogo />
          </Link>
          <div className="flex items-center gap-2.5">
            <ThemeToggle />
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-200 dark:hover:bg-obsidian-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Landing
            </Link>
          </div>
        </div>
      </header>

      <main className="command-grid-bg flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-lg space-y-5">
          {activeSession ? (
            <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-obsidian-900">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Active Non-Sliding Session
                </span>
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  {activeSession.ttl_policy_hours}h Policy
                </span>
              </div>

              <h1 className="mt-4 text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
                Signed in as {activeSession.user.full_name}
              </h1>
              <p className="mt-1 font-mono text-xs text-slate-600 dark:text-slate-300">
                {activeSession.user.email} · {activeSession.user.role}
              </p>

              <div className="mt-4 space-y-2 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-3.5 font-mono text-[11px] dark:border-slate-800 dark:bg-obsidian-950">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Auth Provider</span>
                  <span className="text-slate-800 dark:text-slate-200">
                    {activeSession.auth_provider}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Expires At (Strict)</span>
                  <span className="text-slate-800 dark:text-slate-200">
                    {new Date(activeSession.expires_at).toLocaleString()}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Remaining TTL</span>
                  <span className="text-emerald-700 dark:text-emerald-400">
                    {Math.floor(activeSession.remaining_seconds / 3600)}h{" "}
                    {Math.floor((activeSession.remaining_seconds % 3600) / 60)}m
                  </span>
                </div>
              </div>

              <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
                <Link
                  href="/dashboard"
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
                >
                  Continue to Dashboard
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <button
                  type="button"
                  disabled={isLoggingOut}
                  onClick={handleLogout}
                  className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#E5E7EB] bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-200 dark:hover:bg-obsidian-800"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-obsidian-900">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Cloudflare Turnstile Gate
                </span>
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  /login
                </span>
              </div>

              <h1 className="mt-4 text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
                Sign in or Sign up to RemediateHQ
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Passwordless Email OTP and Google / Microsoft Entra ID SSO for{" "}
                <span className="font-mono text-slate-800 dark:text-slate-200">PayBridge NG</span>.
              </p>

              {/* Auth Method Switcher */}
              <div className="mt-5 grid grid-cols-2 gap-1.5 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-1 dark:border-slate-800 dark:bg-obsidian-950">
                <button
                  type="button"
                  onClick={() => setAuthTab("otp")}
                  className={`rounded-lg py-1.5 text-xs font-medium transition ${
                    authTab === "otp"
                      ? "bg-white text-slate-900 shadow-sm dark:bg-obsidian-850 dark:text-slate-50"
                      : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                  }`}
                >
                  Passwordless Email OTP
                </button>
                <button
                  type="button"
                  onClick={() => setAuthTab("sso")}
                  className={`rounded-lg py-1.5 text-xs font-medium transition ${
                    authTab === "sso"
                      ? "bg-white text-slate-900 shadow-sm dark:bg-obsidian-850 dark:text-slate-50"
                      : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                  }`}
                >
                  Google &amp; Microsoft SSO
                </button>
              </div>

              {/* Cloudflare Turnstile Gate */}
              <div className="mt-4">
                <TurnstileGate
                  token={turnstileToken}
                  onTokenChange={setTurnstileToken}
                  resetSignal={turnstileResetSignal}
                />
              </div>

              {/* Active Auth Method Form */}
              <div className="mt-4">
                {authTab === "otp" ? (
                  <EmailOtpForm
                    turnstileToken={turnstileToken}
                    onRequireTurnstileReset={() =>
                      setTurnstileResetSignal((prev) => prev + 1)
                    }
                    onAuthenticated={(session) => setActiveSession(session)}
                  />
                ) : (
                  <OAuthProviderButtons turnstileToken={turnstileToken} />
                )}
              </div>
            </div>
          )}

          <SessionRetentionCard />
        </div>
      </main>

      <AssuranceDisclaimerFooter />
    </div>
  );
}
