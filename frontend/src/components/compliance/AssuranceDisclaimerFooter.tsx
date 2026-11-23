import React from "react";
import Link from "next/link";
import { RhqLogo } from "@/components/brand/RhqLogo";

export function AssuranceDisclaimerFooter() {
  return (
    <footer className="w-full max-w-none border-t border-slate-200 bg-[#F8FAFC] transition-colors dark:border-slate-800/90 dark:bg-[#070B14]">
      <div className="rhq-container space-y-5 py-6 sm:py-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex min-w-0 items-center gap-3">
            <RhqLogo compact />
            <div className="min-w-0">
              <span className="block text-sm font-semibold text-slate-900 dark:text-slate-50">
                RemediateHQ
              </span>
              <span className="block text-xs text-slate-600 dark:text-slate-400">
                Control Evidence and Compliance Assurance Platform · PayBridge NG Edition
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-600 sm:gap-5 dark:text-slate-400">
            <Link href="/controls" className="hover:text-slate-900 dark:hover:text-white">
              Controls
            </Link>
            <Link href="/testing" className="hover:text-slate-900 dark:hover:text-white">
              Testing
            </Link>
            <Link href="/reports" className="hover:text-slate-900 dark:hover:text-white">
              Reports
            </Link>
            <Link href="/privacy" className="hover:text-slate-900 dark:hover:text-white">
              Privacy
            </Link>
            <Link href="/cookies" className="hover:text-slate-900 dark:hover:text-white">
              Cookies
            </Link>
            <Link href="/terms" className="hover:text-slate-900 dark:hover:text-white">
              Terms
            </Link>
            <Link
              href="/login"
              className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
            >
              Portal Sign In
            </Link>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200/90 bg-white p-4 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-obsidian-900">
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            <strong className="font-semibold text-slate-900 dark:text-white">
              Compliance Assurance Notice:
            </strong>{" "}
            RemediateHQ supports structured control evidence management, independent effectiveness
            testing, and audit readiness using a fictitious Nigerian FinTech dataset (
            <span className="font-mono text-slate-800 dark:text-slate-200">PayBridge NG</span>).
            Completing workflows or exporting Assurance Reports does{" "}
            <strong className="font-semibold text-slate-900 dark:text-slate-100">not</strong>{" "}
            automatically certify an organization.
          </p>
          <span className="shrink-0 font-mono text-[11px] text-slate-500 dark:text-slate-400">
            NIST CSF 2.0 · GRC208 GROUP 2
          </span>
        </div>
      </div>
    </footer>
  );
}
