import React from "react";
import { Clock, Lock, ShieldCheck } from "lucide-react";

export function SessionRetentionCard() {
  return (
    <section className="rounded-xl border border-[#E5E7EB] bg-white p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-obsidian-900 dark:text-slate-400">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
          <Clock className="h-4 w-4 text-emerald-500" />
          Strict Non-Sliding Session Retention
        </div>
        <span className="rounded border border-[#E5E7EB] bg-[#FAFAFA] px-2 py-0.5 font-mono text-[10px] text-slate-600 dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-300">
          HttpOnly · SameSite=Lax
        </span>
      </div>

      <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
        <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3 dark:border-slate-800 dark:bg-obsidian-950">
          <div className="flex items-center justify-between">
            <span className="font-medium text-slate-800 dark:text-slate-200">
              Standard Users / Consumers
            </span>
            <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
              24h Max
            </span>
          </div>
          <p className="mt-1.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
            CONTROL_OWNER · EVIDENCE_REVIEWER · READ_ONLY_AUDITOR
          </p>
        </div>

        <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3 dark:border-slate-800 dark:bg-obsidian-950">
          <div className="flex items-center justify-between">
            <span className="font-medium text-slate-800 dark:text-slate-200">
              Admins &amp; Super-Admins
            </span>
            <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-700 dark:text-amber-300">
              12h Strict
            </span>
          </div>
          <p className="mt-1.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
            ADMIN · SUPER_ADMIN (auto-revokes 24h tokens on elevation)
          </p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E7EB] pt-2.5 text-[11px] dark:border-slate-800">
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
          Cloudflare Turnstile enforced before OTP/OAuth issuance
        </span>
        <span className="inline-flex items-center gap-1 font-mono text-[10px] text-slate-500">
          <Lock className="h-3 w-3" />
          No debug bypasses
        </span>
      </div>
    </section>
  );
}
