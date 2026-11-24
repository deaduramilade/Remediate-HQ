import React from "react";
import Link from "next/link";
import { RhqLogo } from "@/components/brand/RhqLogo";

const PLATFORM_MODULE_LINKS = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/controls", label: "Controls Library" },
  { href: "/evidence", label: "Evidence Vault" },
  { href: "/testing", label: "Control Testing" },
  { href: "/findings", label: "Findings & CAPA" },
  { href: "/reports", label: "Reports" },
  { href: "/audit-log", label: "Audit Log" },
] as const;

const QUICK_LINKS = [
  { href: "/", label: "Home" },
  { href: "/#workflow", label: "Workflow" },
  { href: "/#security", label: "Security & Roles" },
  { href: "/#faq", label: "Project FAQ" },
  { href: "/login", label: "Portal Sign In" },
  { href: "/admin", label: "Admin Console" },
] as const;

const LEGAL_LINKS = [
  { href: "/privacy", label: "Privacy Notice" },
  { href: "/cookies", label: "Cookie Notice" },
  { href: "/terms", label: "Terms of Use" },
] as const;

export function AssuranceDisclaimerFooter() {
  return (
    <footer className="w-full max-w-none border-t border-slate-200 bg-[#F8FAFC] transition-colors dark:border-slate-800/90 dark:bg-[#070B14]">
      <div className="rhq-container space-y-6 py-8 sm:py-10">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-12">
          {/* Brand & Posture */}
          <div className="space-y-3 lg:col-span-4">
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
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Deterministic NIST CSF 2.0 evidence governance, independent operating testing,
              Segregation of Duties enforcement, and closed-loop CAPA remediation for GRC208
              Capstone Group 2.
            </p>
            <div className="flex flex-wrap gap-1.5 font-mono text-[10px] font-medium">
              <span className="rounded border border-slate-200 bg-white px-2 py-0.5 text-slate-700 dark:border-slate-800 dark:bg-obsidian-900 dark:text-slate-300">
                NIST CSF 2.0
              </span>
              <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-emerald-700 dark:text-emerald-300">
                Cloudflare Protected
              </span>
              <span className="rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-amber-800 dark:text-amber-300">
                20m / 30m Lock
              </span>
            </div>
          </div>

          {/* Platform Modules */}
          <div className="space-y-2.5 lg:col-span-3">
            <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Platform Modules
            </h2>
            <ul className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs text-slate-600 sm:grid-cols-1 dark:text-slate-300">
              {PLATFORM_MODULE_LINKS.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="transition hover:text-slate-900 dark:hover:text-white"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Quick Links */}
          <div className="space-y-2.5 lg:col-span-2">
            <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Quick Links
            </h2>
            <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
              {QUICK_LINKS.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className={`transition hover:text-slate-900 dark:hover:text-white ${
                      item.href === "/login"
                        ? "font-semibold text-emerald-700 dark:text-emerald-400"
                        : ""
                    }`}
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Legal & Compliance */}
          <div className="space-y-2.5 lg:col-span-3">
            <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Legal &amp; Compliance
            </h2>
            <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
              {LEGAL_LINKS.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="transition hover:text-slate-900 dark:hover:text-white"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
            <p className="pt-1 font-mono text-[10px] leading-relaxed text-slate-500 dark:text-slate-400">
              Strictly necessary cookies only · NDPA 2023 aligned · MIT License
            </p>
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
