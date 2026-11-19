"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Clock, KeyRound, Mail, ShieldCheck } from "lucide-react";
import { RhqLogo } from "@/components/brand/RhqLogo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { AssuranceDisclaimerFooter } from "@/components/compliance/AssuranceDisclaimerFooter";

export default function LoginPage() {
  const [authTab, setAuthTab] = useState<"otp" | "sso">("otp");
  const [email, setEmail] = useState("");
  const [turnstileReady, setTurnstileReady] = useState(false);

  return (
    <div className="flex min-h-screen flex-col bg-[#FAFAFA] text-slate-900 dark:bg-obsidian-950 dark:text-slate-100">
      <header className="border-b border-slate-200/80 bg-white/85 backdrop-blur-md dark:border-slate-800/80 dark:bg-obsidian-950/85">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link href="/">
            <RhqLogo />
          </Link>
          <div className="flex items-center gap-2.5">
            <ThemeToggle />
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-200 dark:hover:bg-obsidian-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Landing
            </Link>
          </div>
        </div>
      </header>

      <main className="command-grid-bg flex flex-1 items-center justify-center px-4 py-12">
        <div className="w-full max-w-md space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xl shadow-slate-900/5 dark:border-slate-800 dark:bg-obsidian-900">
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
              Sign in to RemediateHQ
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Passwordless Email OTP and Google / Microsoft Entra ID SSO for{" "}
              <span className="font-mono text-slate-800 dark:text-slate-200">PayBridge NG</span>.
            </p>

            {/* Tab Switcher */}
            <div className="mt-5 grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-obsidian-950">
              <button
                type="button"
                onClick={() => setAuthTab("otp")}
                className={`rounded-lg py-1.5 text-xs font-medium transition ${
                  authTab === "otp"
                    ? "bg-white text-slate-900 shadow-sm dark:bg-obsidian-850 dark:text-slate-50"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                Email OTP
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
                Google & Microsoft SSO
              </button>
            </div>

            {/* Cloudflare Turnstile Widget Placeholder */}
            <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3.5 dark:border-slate-700 dark:bg-obsidian-950">
              <div className="flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                    Cloudflare Turnstile Challenge
                  </p>
                  <p className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                    NEXT_PUBLIC_CLOUDFLARE_TURNSTILE_SITE_KEY
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTurnstileReady((prev) => !prev)}
                  className={`rounded-md border px-2.5 py-1 font-mono text-[11px] font-medium transition ${
                    turnstileReady
                      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                      : "border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-300"
                  }`}
                >
                  {turnstileReady ? "Widget Armed" : "Placeholder"}
                </button>
              </div>
            </div>

            {authTab === "otp" ? (
              <form
                className="mt-4 space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                }}
              >
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Work Email Address
                  </span>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="owner@paybridge.ng"
                      className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-100"
                    />
                  </div>
                </label>

                <button
                  type="submit"
                  disabled={!turnstileReady}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Request 6-Digit Email OTP (10m TTL)
                </button>
                <p className="text-center font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  Backend endpoint: POST /api/auth/otp/request (Pending Step 2 wiring)
                </p>
              </form>
            ) : (
              <div className="mt-4 space-y-2.5">
                <button
                  type="button"
                  disabled={!turnstileReady}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-100 dark:hover:bg-obsidian-800"
                >
                  Continue with Google OAuth 2.0 (PKCE)
                </button>
                <button
                  type="button"
                  disabled={!turnstileReady}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-100 dark:hover:bg-obsidian-800"
                >
                  Continue with Microsoft Entra ID
                </button>
                <p className="text-center font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  Turnstile verification required prior to OAuth state issuance.
                </p>
              </div>
            )}
          </div>

          {/* Non-Sliding Session Policy Notice */}
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-obsidian-900 dark:text-slate-400">
            <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-200">
              <Clock className="h-3.5 w-3.5 text-emerald-500" />
              Strict Non-Sliding Session Policy
            </div>
            <p className="mt-1 leading-relaxed">
              Standard users expire strictly at <span className="font-mono">24h</span>;{" "}
              <span className="font-mono">ADMIN</span> and{" "}
              <span className="font-mono">SUPER_ADMIN</span> sessions expire strictly at{" "}
              <span className="font-mono">12h</span>. No unauthenticated debug bypasses exist.
            </p>
          </div>
        </div>
      </main>

      <AssuranceDisclaimerFooter />
    </div>
  );
}
