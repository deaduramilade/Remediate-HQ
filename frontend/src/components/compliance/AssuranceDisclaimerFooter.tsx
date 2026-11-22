import React from "react";
import { ShieldAlert } from "lucide-react";

export function AssuranceDisclaimerFooter() {
  return (
    <footer className="w-full max-w-none border-t border-slate-200 bg-white/90 dark:border-slate-800/80 dark:bg-obsidian-950/95">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-3 px-6 py-6 text-xs text-slate-600 sm:flex-row sm:items-center sm:justify-between lg:px-10 dark:text-slate-400">
        <div className="flex items-start gap-2.5">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <p className="leading-relaxed">
            <span className="font-semibold text-slate-900 dark:text-slate-200">
              GRC208 Compliance Assurance Disclaimer:
            </span>{" "}
            RemediateHQ supports structured control evidence tracking, independent effectiveness
            testing, and CAPA audit readiness for a fictitious Nigerian FinTech dataset (
            <span className="font-mono text-slate-800 dark:text-slate-200">PayBridge NG</span>).
            Use of this platform or its exported Assurance Reports does{" "}
            <strong className="font-semibold text-slate-900 dark:text-slate-100">
              not
            </strong>{" "}
            automatically certify an organization.
          </p>
        </div>
        <div className="shrink-0 font-mono text-[11px] text-slate-500 dark:text-slate-500">
          NIST CSF 2.0 · GRC208 GROUP 2
        </div>
      </div>
    </footer>
  );
}
