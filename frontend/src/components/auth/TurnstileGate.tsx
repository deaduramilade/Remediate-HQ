"use client";

import React, { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, ShieldAlert, ShieldCheck } from "lucide-react";

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          theme?: "light" | "dark" | "auto";
          callback?: (token: string) => void;
          "expired-callback"?: () => void;
          "error-callback"?: () => void;
        }
      ) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId?: string) => void;
    };
  }
}

interface TurnstileGateProps {
  token: string | null;
  onTokenChange: (token: string | null) => void;
  resetSignal?: number;
}

const TURNSTILE_SCRIPT_SRC =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const DEV_SANDBOX_TOKEN = "cf-turnstile-dev-verified";

function isConfiguredTurnstileKey(siteKey: string | undefined): siteKey is string {
  if (!siteKey) return false;
  const trimmed = siteKey.trim();
  return trimmed.length > 0 && !trimmed.endsWith("_dummy_site_key");
}

export function TurnstileGate({
  token,
  onTokenChange,
  resetSignal = 0,
}: TurnstileGateProps) {
  const siteKey = process.env.NEXT_PUBLIC_CLOUDFLARE_TURNSTILE_SITE_KEY;
  const isDev = process.env.NODE_ENV === "development";
  const hasRealKey = isConfiguredTurnstileKey(siteKey);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenChangeRef = useRef(onTokenChange);
  const [scriptError, setScriptError] = useState(false);

  onTokenChangeRef.current = onTokenChange;

  useEffect(() => {
    if (!hasRealKey || !siteKey || !containerRef.current) {
      return;
    }

    let cancelled = false;

    const mountWidget = () => {
      if (cancelled || !containerRef.current || !window.turnstile) return;
      if (widgetIdRef.current) {
        window.turnstile.remove(widgetIdRef.current);
        widgetIdRef.current = null;
      }

      const isDark = document.documentElement.classList.contains("dark");
      widgetIdRef.current = window.turnstile.render(containerRef.current, {
        sitekey: siteKey,
        theme: isDark ? "dark" : "light",
        callback: (verifiedToken) => onTokenChangeRef.current(verifiedToken),
        "expired-callback": () => onTokenChangeRef.current(null),
        "error-callback": () => onTokenChangeRef.current(null),
      });
    };

    if (window.turnstile) {
      mountWidget();
    } else {
      const existingScript = document.querySelector<HTMLScriptElement>(
        `script[src="${TURNSTILE_SCRIPT_SRC}"]`
      );
      const handleLoad = () => mountWidget();
      const handleError = () => {
        if (!cancelled) setScriptError(true);
      };

      if (existingScript) {
        existingScript.addEventListener("load", handleLoad);
        existingScript.addEventListener("error", handleError);
        return () => {
          cancelled = true;
          existingScript.removeEventListener("load", handleLoad);
          existingScript.removeEventListener("error", handleError);
        };
      }

      const script = document.createElement("script");
      script.src = TURNSTILE_SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      script.addEventListener("load", handleLoad);
      script.addEventListener("error", handleError);
      document.head.appendChild(script);

      return () => {
        cancelled = true;
        script.removeEventListener("load", handleLoad);
        script.removeEventListener("error", handleError);
        if (widgetIdRef.current && window.turnstile) {
          window.turnstile.remove(widgetIdRef.current);
          widgetIdRef.current = null;
        }
      };
    }

    return () => {
      cancelled = true;
      if (widgetIdRef.current && window.turnstile) {
        window.turnstile.remove(widgetIdRef.current);
        widgetIdRef.current = null;
      }
    };
  }, [hasRealKey, siteKey]);

  useEffect(() => {
    if (resetSignal === 0) return;
    onTokenChangeRef.current(null);
    if (hasRealKey && widgetIdRef.current && window.turnstile) {
      window.turnstile.reset(widgetIdRef.current);
    }
  }, [resetSignal, hasRealKey]);

  if (hasRealKey) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-obsidian-950">
        <div className="mb-2.5 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 dark:text-slate-200">
            <ShieldCheck className="h-4 w-4 text-emerald-500" />
            Cloudflare Turnstile Verification
          </span>
          <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
            {token ? "VERIFIED" : "REQUIRED"}
          </span>
        </div>

        <div ref={containerRef} className="min-h-[65px]" />

        {scriptError && (
          <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">
            Unable to load Cloudflare Turnstile challenge script. Check network or CSP settings.
          </p>
        )}
      </div>
    );
  }

  if (isDev) {
    const isArmed = token === DEV_SANDBOX_TOKEN;
    return (
      <div className="rounded-xl border border-dashed border-amber-500/40 bg-amber-50/70 p-3.5 dark:bg-amber-500/10">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              Dev-Only Turnstile Sandbox (NODE_ENV=development)
            </p>
            <p className="text-[11px] leading-relaxed text-amber-800/90 dark:text-amber-200/80">
              No live <span className="font-mono">NEXT_PUBLIC_CLOUDFLARE_TURNSTILE_SITE_KEY</span>{" "}
              is configured. Disabled automatically in production builds.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onTokenChange(isArmed ? null : DEV_SANDBOX_TOKEN)}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] font-medium transition ${
              isArmed
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                : "border-amber-500/40 bg-white text-amber-800 hover:bg-amber-50 dark:bg-obsidian-900 dark:text-amber-200 dark:hover:bg-obsidian-850"
            }`}
          >
            {isArmed && <CheckCircle2 className="h-3.5 w-3.5" />}
            {isArmed ? "Verified" : "Verify Dev"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-rose-500/40 bg-rose-50 p-3.5 dark:bg-rose-500/10">
      <div className="flex items-start gap-2.5 text-xs text-rose-700 dark:text-rose-300">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
        <div>
          <p className="font-semibold">Cloudflare Turnstile Key Missing</p>
          <p className="mt-1 leading-relaxed">
            Authentication is disabled because{" "}
            <span className="font-mono">NEXT_PUBLIC_CLOUDFLARE_TURNSTILE_SITE_KEY</span> is not
            configured for this environment.
          </p>
        </div>
      </div>
    </div>
  );
}
