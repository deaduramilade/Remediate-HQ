import React from "react";
import { LegalPageShell } from "@/components/compliance/LegalPageShell";

export default function CookiesPage() {
  return (
    <LegalPageShell
      activePath="/cookies"
      badge="Strictly Necessary Cookies Only"
      title="RemediateHQ Cookie & Browser Storage Notice"
      subtitle="Details on strictly necessary authentication, anti-CSRF, Cloudflare Turnstile cookies, and local theme preferences."
      effectiveDate="2026-11-23"
    >
      <section className="rounded-xl border border-emerald-500/30 bg-emerald-50/75 p-4 text-xs text-emerald-950 dark:bg-emerald-500/10 dark:text-emerald-200">
        <strong>Zero Marketing or Analytics Trackers:</strong> RemediateHQ does not deploy
        advertising pixels, behavioral profiling cookies, or third-party analytics SDKs. Only
        strictly necessary security cookies and visual theme preferences are used.
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          1. Strictly Necessary Cookies
        </h2>
        <div className="overflow-x-auto rounded-xl border border-[#E5E7EB] dark:border-slate-800">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E5E7EB] bg-[#FAFAFA] font-mono text-[11px] text-slate-500 dark:border-slate-800 dark:bg-obsidian-950 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Cookie</th>
                <th className="px-4 py-2.5">Purpose</th>
                <th className="px-4 py-2.5">Attributes &amp; Lifetime</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB] dark:divide-slate-800">
              <tr>
                <td className="px-4 py-3 font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                  rhq_session
                </td>
                <td className="px-4 py-3">
                  Authenticates session on API requests and enforces RBAC &amp; Segregation of Duties.
                </td>
                <td className="px-4 py-3 font-mono text-[11px]">
                  HttpOnly, SameSite=Lax, Secure (non-dev). 20m User / 30m Admin Turnstile lock
                  within 24h User / 12h Admin non-sliding caps.
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                  rhq_oauth_state
                </td>
                <td className="px-4 py-3">
                  Cryptographic anti-CSRF state during Google / Microsoft OAuth 2.0 PKCE sign-in.
                </td>
                <td className="px-4 py-3 font-mono text-[11px]">
                  HttpOnly, SameSite=Lax, 10-minute handshake TTL (cleared on callback).
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                  Cloudflare (__cf_bm / cf_clearance)
                </td>
                <td className="px-4 py-3">
                  Edge WAF and Turnstile bot challenge verification on /login and locked session
                  resume checks when enabled.
                </td>
                <td className="px-4 py-3 font-mono text-[11px]">
                  Managed by Cloudflare strictly for automated abuse prevention.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          2. Local UI Theme Preference &amp; Revocation
        </h2>
        <p>
          The Dark Command-Center / Light Enterprise toggle stores only a visual{" "}
          <span className="font-mono text-xs">rhq-theme</span> preference in browser storage and
          contains zero credentials or evidence data. Clicking <strong>Sign Out</strong> immediately
          revokes the server session and clears <span className="font-mono text-xs">rhq_session</span>.
        </p>
      </section>
    </LegalPageShell>
  );
}
