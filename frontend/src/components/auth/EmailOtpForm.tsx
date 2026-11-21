"use client";

import React, { useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  RotateCcw,
  User,
} from "lucide-react";
import OtpInput from "@/components/ui/otp-input";
import { useTheme } from "@/components/theme/ThemeProvider";
import {
  AuthApiError,
  requestEmailOtp,
  verifyEmailOtp,
} from "@/lib/auth-client";
import type { OtpRequestResponse, SessionInfoResponse } from "@/types/grc";

interface EmailOtpFormProps {
  turnstileToken: string | null;
  onRequireTurnstileReset: () => void;
  onAuthenticated: (session: SessionInfoResponse) => void;
}

const PAYBRIDGE_QUICK_PERSONAS = [
  { label: "Owner (24h)", email: "adaeze.okafor@paybridge.ng", fullName: "Adaeze Okafor" },
  { label: "Reviewer (24h)", email: "tunde.bakare@paybridge.ng", fullName: "Tunde Bakare" },
  { label: "Auditor (24h)", email: "kemi.folarin@paybridge.ng", fullName: "Kemi Folarin" },
  { label: "Admin (12h)", email: "dolapo.johnson@paybridge.ng", fullName: "Dolapo Johnson" },
  { label: "Super-Admin (12h)", email: "samuel.okunribido@paybridge.ng", fullName: "Samuel Okunribido" },
];

export function EmailOtpForm({
  turnstileToken,
  onRequireTurnstileReset,
  onAuthenticated,
}: EmailOtpFormProps) {
  const { theme } = useTheme();
  const [step, setStep] = useState<"request" | "verify">("request");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpMeta, setOtpMeta] = useState<OtpRequestResponse | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLockedOut, setIsLockedOut] = useState(false);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const isSubmittingRef = useRef(false);

  const normalizedEmail = email.trim().toLowerCase();
  const canRequest = Boolean(turnstileToken && normalizedEmail.includes("@") && !isSubmitting);
  const canVerify = Boolean(/^\d{6}$/.test(otpCode.trim()) && !isSubmitting && !isLockedOut);

  async function handleRequestOtp(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!turnstileToken) {
      setErrorMessage("Complete Cloudflare Turnstile verification before requesting an OTP.");
      return;
    }

    setErrorMessage(null);
    setErrorStatus(null);
    setIsLockedOut(false);
    setIsSubmitting(true);
    try {
      const response = await requestEmailOtp({
        email: normalizedEmail,
        turnstile_token: turnstileToken,
        full_name: fullName.trim() || undefined,
      });
      setOtpMeta(response);
      setOtpCode("");
      setStep("verify");
    } catch (error) {
      if (error instanceof AuthApiError) {
        setErrorStatus(error.status);
        setErrorMessage(error.message);
      } else {
        setErrorStatus(null);
        setErrorMessage("Unable to reach authentication API. Verify the backend server is running.");
      }
      onRequireTurnstileReset();
    } finally {
      setIsSubmitting(false);
    }
  }

  async function check(code: string): Promise<boolean> {
    const cleanedCode = code.replace(/\D/g, "").slice(0, 6);
    setOtpCode(cleanedCode);

    if (isSubmittingRef.current || isLockedOut) {
      return false;
    }

    if (!/^\d{6}$/.test(cleanedCode)) {
      setErrorStatus(null);
      setErrorMessage("Enter the 6-digit numeric passcode sent to your email.");
      return false;
    }

    setErrorMessage(null);
    setErrorStatus(null);
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    try {
      const session = await verifyEmailOtp({
        email: normalizedEmail,
        otp_code: cleanedCode,
      });
      onAuthenticated(session);
      return true;
    } catch (error) {
      if (error instanceof AuthApiError) {
        setErrorStatus(error.status);
        if (error.status === 403) {
          setIsLockedOut(true);
        }
        setErrorMessage(error.message);
      } else {
        setErrorStatus(null);
        setErrorMessage("Unable to verify OTP due to a network error.");
      }
      return false;
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  async function handleVerifyOtp(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await check(otpCode);
  }

  function handleResetToEmailStep() {
    setStep("request");
    setOtpCode("");
    setOtpMeta(null);
    setIsLockedOut(false);
    setErrorStatus(null);
    setErrorMessage(null);
    onRequireTurnstileReset();
  }

  if (step === "verify" && otpMeta) {
    return (
      <form onSubmit={handleVerifyOtp} className="space-y-4">
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:text-emerald-200">
          <div className="flex items-center gap-2 font-semibold">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            6-Digit OTP Dispatched
          </div>
          <p className="mt-1 leading-relaxed">
            Sent to <span className="font-mono font-medium">{otpMeta.masked_email}</span> ·
            Expires in <span className="font-mono">{Math.round(otpMeta.expires_in_seconds / 60)}m</span> ·
            Remaining quota: <span className="font-mono">{otpMeta.rate_limit_remaining}</span>
          </p>
          {otpMeta.dev_otp_preview && (
            <div className="mt-2 flex items-center justify-between rounded-lg border border-amber-500/30 bg-amber-50/80 px-2.5 py-1.5 font-mono text-[11px] text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
              <span>
                Dev Sandbox OTP: <strong>{otpMeta.dev_otp_preview}</strong>
              </span>
              <button
                type="button"
                disabled={isLockedOut || isSubmitting}
                onClick={() => setOtpCode(otpMeta.dev_otp_preview ?? "")}
                className="rounded border border-amber-500/40 bg-white px-2 py-0.5 text-[10px] font-semibold hover:bg-amber-50 disabled:opacity-50 dark:bg-obsidian-900 dark:hover:bg-obsidian-800"
              >
                Fill Code
              </button>
            </div>
          )}
        </div>

        <div className="space-y-2 overflow-visible">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
              6-Digit One-Time Passcode
            </p>
            <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
              Paste or type 6 digits · 3-strike lock
            </span>
          </div>
          <OtpInput
            length={6}
            verify={(code) => check(code)}
            theme={theme}
            value={otpCode}
            onChange={setOtpCode}
            disabled={isSubmitting || isLockedOut}
            autoFocus
            hint={
              isLockedOut
                ? "Passcode locked (HTTP 403). Request a new OTP below."
                : undefined
            }
          />
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-50 p-2.5 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
          >
            {errorStatus === 403 ? (
              <Lock className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <div>
              {errorStatus && (
                <span className="mr-1.5 rounded border border-rose-500/30 bg-rose-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold dark:bg-rose-500/20">
                  {errorStatus === 403 ? "403 LOCKED" : `${errorStatus} INVALID`}
                </span>
              )}
              <span>{errorMessage}</span>
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={!canVerify}
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
        >
          {isSubmitting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <KeyRound className="h-3.5 w-3.5" />
          )}
          Verify OTP &amp; Issue Session
        </button>

        <button
          type="button"
          onClick={handleResetToEmailStep}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-300 dark:hover:bg-obsidian-800"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Use a different email or request new code
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={handleRequestOtp} className="space-y-3.5">
      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
          Work Email Address
        </span>
        <div className="relative">
          <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@paybridge.ng"
            className="w-full rounded-lg border border-[#E5E7EB] bg-white py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-100"
          />
        </div>
      </label>

      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
          Full Name <span className="font-normal text-slate-400">(optional for first-time sign-up)</span>
        </span>
        <div className="relative">
          <User className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Adaeze Okafor"
            className="w-full rounded-lg border border-[#E5E7EB] bg-white py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-100"
          />
        </div>
      </label>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-50 p-2.5 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      <button
        type="submit"
        disabled={!canRequest}
        className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
      >
        {isSubmitting ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <KeyRound className="h-3.5 w-3.5" />
        )}
        Send 6-Digit Email OTP (10m TTL)
      </button>

      <p className="text-center font-mono text-[11px] text-slate-500 dark:text-slate-400">
        Rate-limited: max 5 requests / 15m per IP &amp; email
      </p>

      <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-3 dark:border-slate-800 dark:bg-obsidian-950">
        <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Quick-Fill PayBridge NG Persona
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {PAYBRIDGE_QUICK_PERSONAS.map((persona) => (
            <button
              key={persona.email}
              type="button"
              onClick={() => {
                setEmail(persona.email);
                setFullName(persona.fullName);
                setErrorMessage(null);
              }}
              className="rounded-md border border-[#E5E7EB] bg-white px-2 py-1 font-mono text-[10px] font-medium text-slate-700 transition hover:border-emerald-500/40 hover:text-emerald-700 dark:border-slate-700 dark:bg-obsidian-900 dark:text-slate-300 dark:hover:text-emerald-300"
            >
              {persona.label}
            </button>
          ))}
        </div>
      </div>
    </form>
  );
}
