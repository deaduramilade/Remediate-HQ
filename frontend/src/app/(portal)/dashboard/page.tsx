import React from "react";
import Link from "next/link";
import { ArrowRight, Clock } from "lucide-react";
import { ModulePlaceholder } from "@/components/ui/ModulePlaceholder";

const DASHBOARD_KPIS = [
  { label: "Pending Requests", value: "06", tone: "text-amber-600 dark:text-amber-400" },
  { label: "Expired / Rejected Evidence", value: "02", tone: "text-rose-600 dark:text-rose-400" },
  { label: "Untested Controls", value: "05", tone: "text-slate-700 dark:text-slate-200" },
  { label: "Overdue CAPAs", value: "01", tone: "text-rose-600 dark:text-rose-400" },
];

export default function DashboardPage() {
  return (
    <ModulePlaceholder
      routePath="/dashboard"
      title="Role-Aware Compliance Assurance Dashboard"
      subtitle="Centralized operational view featuring the pinned Newest Assigned Task & Deadline card, four compliance KPI indicators, and decoupled effectiveness breakdown."
      modulePhase="Route Shell · Step 1"
      accessTier="Authenticated User (24h / 12h TTL)"
      invariants={[
        "Always pins the 'Newest Assigned Task & Deadline' card prominently at the top for the designated task owner.",
        "Displays Evidence Completeness separately from Control Operating Effectiveness.",
        "Restricts KPI drill-downs and attachments via server-side RBAC.",
      ]}
      plannedCapabilities={[
        "Live DB counts for Pending Requests, Expired/Rejected Evidence, Untested Controls, and Overdue CAPAs.",
        "Segmented effectiveness breakdown bar (Effective, Ineffective, Not Assessed).",
        "Priority Needs-Attention queue opening right-hand slide-over inspection drawers.",
      ]}
    >
      {/* Pinned Newest Assigned Task Banner Placeholder */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-5 sm:flex-row sm:items-center dark:bg-emerald-500/10">
        <div className="space-y-1">
          <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            <Clock className="h-3.5 w-3.5" />
            Newest Assigned Task & Deadline (Pinned Slot)
          </div>
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            EV-019 · Upload Replacement Backup Restoration Proof for CTL-06
          </p>
          <p className="font-mono text-xs text-slate-600 dark:text-slate-300">
            Control: CTL-06 (PR.DS-11) · Due Date Slot Ready · Version v2 Required
          </p>
        </div>
        <Link
          href="/evidence"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
        >
          Open Evidence Vault
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {/* 4 KPI Summary Cards (Max 4 per row) */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {DASHBOARD_KPIS.map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-obsidian-900"
          >
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{kpi.label}</p>
            <p className={`mt-2 font-mono text-2xl font-semibold ${kpi.tone}`}>{kpi.value}</p>
            <p className="mt-1 font-mono text-[10px] text-slate-400 dark:text-slate-500">
              Scaffold preview metric
            </p>
          </div>
        ))}
      </div>
    </ModulePlaceholder>
  );
}
