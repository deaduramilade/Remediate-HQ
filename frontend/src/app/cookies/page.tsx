import React from "react";
import { LegalPageShell } from "@/components/compliance/LegalPageShell";

export default function CookiesPage() {
  return (
    <LegalPageShell
      activePath="/cookies"
      badge="Strictly Necessary Cookies Only"
      title="RemediateHQ Cookie Notice"
      subtitle="Strictly necessary auth, anti-CSRF, Turnstile cookies, and local theme storage."
      effectiveDate="2026-11-23"
    >
      <section className="rounded-xl border border-emerald-500/30 bg-emerald-50/75 p-4 text-xs text-emerald-950 dark:bg-emerald-500/10 dark:text-emerald-200">
        <strong>No Ad or Analytics Trackers:</strong> Uses only essential security cookies and
        local theme storage—never marketing or behavioral cookies.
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
                <th className="px-4 py-2.5">Lifetime</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB] dark:divide-slate-800">
              <tr>
                <td className="px-4 py-3 font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                  rhq_session
                </td>
                <td className="px-4 py-3">
                  Authenticates API sessions and enforces RBAC and SoD.
                </td>
                <td className="px-4 py-3 font-mono text-[11px]">
                  HttpOnly, SameSite=Lax, Secure (non-dev). 20m / 30m Turnstile lock; 24h User / 12h Admin cap.
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                  rhq_oauth_state
                </td>
                <td className="px-4 py-3">
                  Anti-CSRF state during Google / Microsoft OAuth PKCE sign-in.
                </td>
                <td className="px-4 py-3 font-mono text-[11px]">
                  HttpOnly, SameSite=Lax, 10m handshake TTL (cleared on callback).
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                  Cloudflare (__cf_bm / cf_clearance)
                </td>
                <td className="px-4 py-3">
                  WAF &amp; Turnstile checks on /login and locked session resume.
                </td>
                <td className="px-4 py-3 font-mono text-[11px]">
                  Managed by Cloudflare for bot protection.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          2. Theme Storage &amp; Revocation
        </h2>
        <p>
          Theme toggle saves only <span className="font-mono text-xs">rhq-theme</span> in local
          storage (no credentials). Clicking <strong>Sign Out</strong> revokes the server session
          and clears <span className="font-mono text-xs">rhq_session</span> immediately.
        </p>
      </section>
    </LegalPageShell>
  );
}
