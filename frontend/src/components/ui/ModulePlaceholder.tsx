import React from "react";
import Link from "next/link";
import { ArrowLeft, Lock, ShieldCheck } from "lucide-react";

interface ModulePlaceholderProps {
  routePath: string;
  title: string;
  subtitle: string;
  modulePhase: string;
  accessTier: string;
  invariants: string[];
  plannedCapabilities: string[];
  children?: React.ReactNode;
}

/**
 * Consistent command-center route placeholder card for GRC208 portal routes.
 */
export function ModulePlaceholder({
  routePath,
  title,
  subtitle,
  modulePhase,
  accessTier,
  invariants,
  plannedCapabilities,
  children,
}: ModulePlaceholderProps) {
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-obsidian-900 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
              {routePath}
            </span>
            <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600 dark:border-slate-700 dark:bg-obsidian-800 dark:text-slate-300">
              {modulePhase}
            </span>
            <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[11px] text-amber-700 dark:text-amber-300">
              <Lock className="h-3 w-3" />
              {accessTier}
            </span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            {title}
          </h1>
          <p className="max-w-3xl text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            {subtitle}
          </p>
        </div>

        <Link
          href="/"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-200 dark:hover:bg-obsidian-800"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Landing
        </Link>
      </div>

      {children}

      <div className="grid gap-6 md:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-obsidian-900">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <ShieldCheck className="h-4 w-4 text-emerald-500" />
            Enforced Compliance & Security Invariants
          </h2>
          <ul className="mt-3 space-y-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            {invariants.map((item) => (
              <li key={item} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-obsidian-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Scaffolded Capabilities Ready for Data Integration
          </h2>
          <ul className="mt-3 space-y-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            {plannedCapabilities.map((item) => (
              <li key={item} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400 dark:bg-slate-500" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

