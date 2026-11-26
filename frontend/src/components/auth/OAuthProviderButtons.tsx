"use client";

import React, { useState } from "react";
import { AlertCircle, ExternalLink, Loader2 } from "lucide-react";
import { AuthApiError, initiateOAuthFlow } from "@/lib/auth-client";

interface OAuthProviderButtonsProps {
  turnstileToken: string | null;
}

export function OAuthProviderButtons({ turnstileToken }: OAuthProviderButtonsProps) {
  const [loadingProvider, setLoadingProvider] = useState<"google" | "microsoft" | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleOAuthSignIn(provider: "google" | "microsoft") {
    if (!turnstileToken) {
      setErrorMessage("Complete Cloudflare Turnstile verification before continuing with SSO.");
      return;
    }

    setErrorMessage(null);
    setLoadingProvider(provider);
    try {
      const result = await initiateOAuthFlow(provider, turnstileToken);
      const allowedOrigin =
        provider === "google"
          ? "https://accounts.google.com/"
          : "https://login.microsoftonline.com/";
      if (!result.authorization_url.startsWith(allowedOrigin)) {
        throw new AuthApiError(
          "Blocked unverified OAuth authorization redirect URL.",
          400
        );
      }
      window.location.assign(result.authorization_url);
    } catch (error) {
      if (error instanceof AuthApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage(
          `Unable to reach ${provider === "google" ? "Google" : "Microsoft"} OAuth endpoint.`
        );
      }
      setLoadingProvider(null);
    }
  }

  return (
    <div className="space-y-3.5">
      <button
        type="button"
        disabled={!turnstileToken || loadingProvider !== null}
        onClick={() => handleOAuthSignIn("google")}
        className="flex min-h-11 w-full items-center justify-between gap-2.5 rounded-lg border border-[#E5E7EB] bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 sm:px-4 sm:text-sm dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-100 dark:hover:bg-obsidian-800"
      >
        <span className="inline-flex min-w-0 items-center gap-3 text-left">
          <svg width="16" height="16" viewBox="0 0 24 24" className="shrink-0" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.4 3.62v3.01h3.88c2.27-2.09 3.58-5.17 3.58-8.84Z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.24 0 5.96-1.07 7.95-2.9l-3.88-3.01c-1.08.72-2.46 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.26v3.1A12 12 0 0 0 12 24Z"
            />
            <path
              fill="#FBBC05"
              d="M5.27 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.37-2.28V6.62H1.26A12 12 0 0 0 0 12c0 1.93.46 3.76 1.26 5.38l4.01-3.1Z"
            />
            <path
              fill="#EA4335"
              d="M12 4.76c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.26 6.62l4.01 3.1C6.22 6.87 8.87 4.76 12 4.76Z"
            />
          </svg>
          <span>Continue with Google (OAuth 2.0 PKCE)</span>
        </span>
        {loadingProvider === "google" ? (
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-slate-400" />
        ) : (
          <ExternalLink className="h-4 w-4 shrink-0 text-slate-400" />
        )}
      </button>

      <button
        type="button"
        disabled={!turnstileToken || loadingProvider !== null}
        onClick={() => handleOAuthSignIn("microsoft")}
        className="flex min-h-11 w-full items-center justify-between gap-2.5 rounded-lg border border-[#E5E7EB] bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 sm:px-4 sm:text-sm dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-100 dark:hover:bg-obsidian-800"
      >
        <span className="inline-flex min-w-0 items-center gap-3 text-left">
          <svg width="16" height="16" viewBox="0 0 21 21" className="shrink-0" aria-hidden="true">
            <rect x="1" y="1" width="9" height="9" fill="#F25022" />
            <rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
            <rect x="1" y="11" width="9" height="9" fill="#00A4EF" />
            <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
          </svg>
          <span>Continue with Microsoft Entra ID</span>
        </span>
        {loadingProvider === "microsoft" ? (
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-slate-400" />
        ) : (
          <ExternalLink className="h-4 w-4 shrink-0 text-slate-400" />
        )}
      </button>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-rose-500/30 bg-rose-50 p-3 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      <p className="pt-1 text-center font-mono text-[11px] text-slate-500 dark:text-slate-400">
        First-time SSO sign-ups provision as{" "}
        <span className="text-slate-700 dark:text-slate-300">CONTROL_OWNER</span> (24h max).
      </p>
    </div>
  );
}

