import React from "react";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { RhqLogo } from "@/components/brand/RhqLogo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { AssuranceDisclaimerFooter } from "@/components/compliance/AssuranceDisclaimerFooter";

interface LegalPageShellProps {
  activePath: "/privacy" | "/cookies" | "/terms";
  badge: string;
  title: string;
  subtitle: string;
  effectiveDate: string;
  children: React.ReactNode;
}

const LEGAL_TABS = [
  { href: "/privacy", label: "Privacy Notice" },
  { href: "/cookies", label: "Cookie Notice" },
  { href: "/terms", label: "Terms of Use" },
] as const;

export function LegalPageShell({
  activePath,
  badge,
  title,
  subtitle,
  effectiveDate,
  children,
}: LegalPageShellProps) {
  return (
    <div className="flex min-h-screen min-h-dvh w-full max-w-none flex-col overflow-x-clip bg-[#FAFAFA] text-slate-900 dark:bg-obsidian-950 dark:text-slate-100">
      <header className="sticky top-0 z-20 w-full border-b border-[#E5E7EB] bg-white/85 backdrop-blur-md dark:border-slate-800/80 dark:bg-obsidian-950/85">
        <div className="rhq-container flex h-16 items-center justify-between gap-2 sm:gap-3">
          <Link href="/" className="min-w-0 shrink">
            <RhqLogo />
          </Link>
          <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
            <ThemeToggle />
            <Link
              href="/"
              className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:px-3 dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-200 dark:hover:bg-obsidian-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden min-[380px]:inline">Home</span>
            </Link>
            <Link
              href="/login"
              className="inline-flex h-9 items-center whitespace-nowrap rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
            >
              Sign In
            </Link>
          </div>
        </div>
      </header>

      <main className="command-grid-bg w-full flex-1 py-8 sm:py-12">
        <div className="rhq-container max-w-4xl space-y-6">
          <nav
            aria-label="Legal documentation navigation"
            className="grid grid-cols-1 gap-1.5 rounded-xl border border-[#E5E7EB] bg-white p-1.5 sm:inline-grid sm:grid-cols-3 dark:border-slate-800 dark:bg-obsidian-900"
          >
            {LEGAL_TABS.map((tab) => {
              const active = tab.href === activePath;
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  className={`rounded-lg px-4 py-2 text-center text-xs font-semibold transition ${
                    active
                      ? "bg-slate-900 text-white dark:bg-emerald-500/15 dark:text-emerald-300"
                      : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                  }`}
                >
                  {tab.label}
                </Link>
              );
            })}
          </nav>

          <article className="space-y-6 rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-obsidian-900">
            <header className="space-y-2 border-b border-[#E5E7EB] pb-5 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {badge}
                </span>
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  Effective: {effectiveDate} · Version 1.0
                </span>
              </div>
              <h1 className="pt-1 text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-50">
                {title}
              </h1>
              <p className="text-xs leading-relaxed text-slate-600 sm:text-sm dark:text-slate-400">
                {subtitle}
              </p>
            </header>

            <div className="space-y-6 text-xs leading-relaxed text-slate-700 sm:text-sm dark:text-slate-300">
              {children}
            </div>
          </article>
        </div>
      </main>

      <AssuranceDisclaimerFooter />
    </div>
  );
}
