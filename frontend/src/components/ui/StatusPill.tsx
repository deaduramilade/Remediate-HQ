import React from "react";

interface StatusPillProps {
  value: string;
  className?: string;
}

const EMERALD_VALUES = new Set(["Effective", "Accepted", "Closed", "Low"]);
const AMBER_VALUES = new Set([
  "Under Review",
  "Requested",
  "Submitted",
  "Open",
  "Remediation Submitted",
  "Medium",
]);
const ROSE_VALUES = new Set([
  "Rejected",
  "Ineffective",
  "Expired",
  "Overdue",
  "Reopened",
  "High",
  "Critical",
]);

export function StatusPill({ value, className = "" }: StatusPillProps) {
  let palette =
    "border-slate-200/90 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-obsidian-800 dark:text-slate-300";

  if (EMERALD_VALUES.has(value)) {
    palette =
      "border-emerald-200/80 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300";
  } else if (AMBER_VALUES.has(value)) {
    palette =
      "border-amber-200/80 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300";
  } else if (ROSE_VALUES.has(value)) {
    palette =
      "border-rose-200/80 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300";
  }

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium whitespace-nowrap ${palette} ${className}`}
    >
      {value}
    </span>
  );
}

