import React from "react";
import { Clock, Lock, ShieldCheck } from "lucide-react";

export function SessionRetentionCard() {
  return (
    <section className="space-y-4 rounded-2xl border border-[#E5E7EB] bg-white p-6 text-xs text-slate-600 shadow-sm sm:p-7 dark:border-slate-800 dark:bg-obsidian-900 dark:text-slate-400">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
          <Clock className="h-4 w-4 text-emerald-500" />
          Strict Non-Sliding Session Retention
        </div>
        <span className="rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-2.5 py-1 font-mono text-[11px] text-slate-600 dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-300">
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
              24h Max
            </span>
          </div>
          <p className="mt-2 font-mono text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
            CONTROL_OWNER · EVIDENCE_REVIEWER · READ_ONLY_AUDITOR
          </p>
        </div>

        <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-4 dark:border-slate-800 dark:bg-obsidian-950">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              Admins &amp; Super-Admins
            </span>
            <span className="shrink-0 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-amber-700 dark:text-amber-300">
              12h Strict
            </span>
          </div>
          <p className="mt-2 font-mono text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
            ADMIN · SUPER_ADMIN (auto-revokes 24h tokens on elevation)
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E7EB] pt-3.5 text-xs dark:border-slate-800">
        <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
          <ShieldCheck className="h-4 w-4 text-emerald-500" />
          Cloudflare Turnstile enforced before OTP/OAuth issuance
        </span>
        <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
          <Lock className="h-3 w-3" />
          No debug bypasses
        </span>
      </div>
    </section>
  );
}
