import React from "react";
import { Clock, Lock, ShieldCheck } from "lucide-react";

export function SessionRetentionCard() {
  return (
    <section className="space-y-5 rounded-2xl border border-[#E5E7EB] bg-white p-4 text-xs text-slate-600 shadow-sm sm:p-6 md:p-7 dark:border-slate-800 dark:bg-obsidian-900 dark:text-slate-400">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E5E7EB] pb-4 dark:border-slate-800">
        <div className="flex min-w-0 items-center gap-3 sm:gap-3.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/rhq-project-emblem-3d.jpg"
            alt="RemediateHQ GRC208 NIST CSF 2.0 Project Emblem"
            className="h-12 w-12 shrink-0 rounded-xl border border-[#E5E7EB] bg-[#070B14] object-cover shadow-xs sm:h-14 sm:w-14 dark:border-slate-700"
          />
          <div className="min-w-0">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              PayBridge NG · Access Control Policy
            </p>
            <h2 className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Clock className="h-4 w-4 shrink-0 text-emerald-500" />
              <span>Strict Non-Sliding Session Retention</span>
            </h2>
          </div>
        </div>
        <span className="shrink-0 rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-2.5 py-1 font-mono text-[11px] text-slate-600 dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-300">
          HttpOnly · SameSite=Lax
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-4 dark:border-slate-800 dark:bg-obsidian-950">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              Standard Users / Consumers
            </span>
            <span className="shrink-0 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
              20m Lock · 24h Cap
            </span>
          </div>
          <p className="mt-2 font-mono text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
            CONTROL_OWNER · EVIDENCE_REVIEWER · READ_ONLY_AUDITOR
          </p>
          <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            Locks every 20 minutes for a Cloudflare Turnstile check; expires unconditionally at 24h.
          </p>
        </div>

        <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-4 dark:border-slate-800 dark:bg-obsidian-950">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              Admins &amp; Super-Admins
            </span>
            <span className="shrink-0 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-amber-700 dark:text-amber-300">
              30m Lock · 12h Cap
            </span>
          </div>
          <p className="mt-2 font-mono text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
            ADMIN · SUPER_ADMIN (auto-revokes prior tokens on elevation)
          </p>
          <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            Locks every 30 minutes for a Cloudflare Turnstile check; expires unconditionally at 12h.
          </p>
        </div>
      </div>

      <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
        When a 20m / 30m session lock timer expires, protected APIs return{" "}
        <span className="font-mono text-slate-800 dark:text-slate-100">423 Locked</span> until that
        same session passes a fresh Cloudflare Turnstile challenge to resume (never extending its
        absolute non-sliding cutoff). Segregation of Duties (
        <span className="font-mono text-slate-800 dark:text-slate-100">403 Forbidden</span>) remains
        enforced across evidence approval, control testing, and CAPA closure.
      </p>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E7EB] pt-3.5 text-xs dark:border-slate-800">
        <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
          <ShieldCheck className="h-4 w-4 text-emerald-500" />
          Turnstile WAF + OTP / OAuth PKCE S256
        </span>
        <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
          <Lock className="h-3 w-3" />
          No debug bypasses
        </span>
      </div>
    </section>
  );
}
