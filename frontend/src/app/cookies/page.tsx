import React from "react";
import { LegalPageShell } from "@/components/compliance/LegalPageShell";

export default function CookiesPage() {
  return (
    <LegalPageShell
      activePath="/cookies"
      badge="Strictly Necessary Cookies Only"
      title="RemediateHQ Cookie Notice"
      subtitle="Essential authentication, anti-bot verification, and local interface preference storage on remediatehq.tech."
      effectiveDate="2026-11-30"
    >
      <section className="rounded-xl border border-emerald-500/30 bg-emerald-50/75 p-4 text-xs text-emerald-950 dark:bg-emerald-500/10 dark:text-emerald-200">
        <strong>Zero Advertising or Analytics Trackers:</strong> RemediateHQ uses only strictly
        necessary security cookies and local theme storage—never marketing, cross-site tracking, or
        behavioral cookies.
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          1. Strictly Necessary Security Cookies
        </h2>
        <div className="overflow-x-auto rounded-xl border border-[#E5E7EB] dark:border-slate-800">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E5E7EB] bg-[#FAFAFA] font-mono text-[11px] text-slate-500 dark:border-slate-800 dark:bg-obsidian-950 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Cookie</th>
                <th className="px-4 py-2.5">Purpose</th>
                <th className="px-4 py-2.5">Security &amp; Lifetime</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB] dark:divide-slate-800">
              <tr>
                <td className="px-4 py-3 font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                  rhq_session
                </td>
                <td className="px-4 py-3">
                  Authenticates server-side sessions and enforces RBAC, Segregation of Duties, and
                  recovery monitoring.
                </td>
                <td className="px-4 py-3 font-mono text-[11px]">
                  HttpOnly, SameSite=Lax, Secure. Non-sliding caps: 24h Standard, 12h Privileged,
                  2h Restricted Recovery.
                </td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                  Cloudflare (__cf_bm / cf_clearance)
                </td>
                <td className="px-4 py-3">
                  Bot protection and Cloudflare Turnstile human verification on sign-in, session
                  resume, and recovery step-up.
                </td>
                <td className="px-4 py-3 font-mono text-[11px]">
                  Managed by Cloudflare strictly for anti-bot security.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          2. Local Preferences &amp; Instant Revocation
        </h2>
        <p>
          The theme toggle stores only <span className="font-mono text-xs">rhq-theme</span> in
          browser local storage (no credentials or personal data). Clicking{" "}
          <strong>Sign Out</strong> or revoking a session in <strong>Settings</strong> immediately
          invalidates the server-side session and clears{" "}
          <span className="font-mono text-xs">rhq_session</span>.
        </p>
      </section>
    </LegalPageShell>
  );
}
