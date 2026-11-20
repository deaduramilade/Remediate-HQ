"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Bell,
  Clock,
  Filter,
  Loader2,
  ShieldAlert,
} from "lucide-react";
import { usePortalSession } from "@/components/auth/PortalSessionProvider";
import { StatusPill } from "@/components/ui/StatusPill";
import { fetchDashboardSummary, GrcApiError } from "@/lib/grc-client";
import type { DashboardSummaryResponse } from "@/types/grc";

export default function DashboardPage() {
  const { session } = usePortalSession();
  const [data, setData] = useState<DashboardSummaryResponse | null>(null);
  const [ownerFilter, setOwnerFilter] = useState("");
  const [periodFilter, setPeriodFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setError(null);
    try {
      const summary = await fetchDashboardSummary({
        owner_id: ownerFilter || undefined,
        assessment_period: periodFilter || undefined,
        status: statusFilter || undefined,
      });
      setData(summary);
    } catch (err) {
      setError(
        err instanceof GrcApiError
          ? err.message
          : "Unable to load PayBridge NG compliance dashboard."
      );
    } finally {
      setLoading(false);
    }
  }, [session, ownerFilter, periodFilter, statusFilter]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  if (loading && !data) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-[#E5E7EB] bg-white p-6 text-xs text-slate-600 dark:border-slate-800 dark:bg-obsidian-900 dark:text-slate-300">
        <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
        Loading PayBridge NG compliance assurance posture...
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-50 p-4 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
        <span>{error}</span>
      </div>
    );
  }

  if (!data) return null;

  const { pinned_newest_task: pinned, kpis, filter_options: opts } = data;
  const totalEvaluated =
    kpis.controls_effective + kpis.controls_ineffective + kpis.controls_not_assessed;
  const pct = (count: number) =>
    totalEvaluated > 0 ? Math.round((count / totalEvaluated) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Pinned Top Banner: Newest Assigned Task & Deadline */}
      {pinned && (
        <section className="flex flex-col justify-between gap-4 rounded-xl border border-emerald-500/35 bg-white p-5 shadow-sm sm:flex-row sm:items-center dark:border-emerald-500/30 dark:bg-obsidian-900">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                <Clock className="h-3.5 w-3.5" />
                Newest Assigned Task &amp; Deadline
              </span>
              <StatusPill value={pinned.status} />
              {pinned.days_until_due < 0 ? (
                <StatusPill value="Overdue" />
              ) : (
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  Due in {pinned.days_until_due} day(s) ({pinned.due_date})
                </span>
              )}
            </div>
            <h1 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-50">
              <span className="font-mono text-emerald-700 dark:text-emerald-400">
                {pinned.task_id}
              </span>{" "}
              · {pinned.title}
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Control{" "}
              <span className="font-mono text-slate-800 dark:text-slate-200">
                {pinned.control_id} ({pinned.nist_csf_code})
              </span>{" "}
              · Assigned Owner: <strong>{pinned.owner_name}</strong> · {pinned.description}
            </p>
          </div>

          <Link
            href={pinned.action_href}
            className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
          >
            Work on Task
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </section>
      )}

      {/* Calm Filter Bar (Owner, Assessment Period, Status) */}
      <section className="flex flex-col justify-between gap-3 rounded-xl border border-[#E5E7EB] bg-white p-4 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-obsidian-900">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
          <Filter className="h-4 w-4 text-emerald-500" />
          <span>Dashboard Filters</span>
        </div>

        <div className="grid flex-1 gap-2.5 sm:max-w-2xl sm:grid-cols-3">
          <select
            aria-label="Filter by Owner"
            value={ownerFilter}
            onChange={(e) => setOwnerFilter(e.target.value)}
            className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-1.5 text-xs text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-200"
          >
            <option value="">All Owners</option>
            {opts.owners.map((u) => (
              <option key={u.id} value={u.id}>
                {u.full_name} ({u.role})
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Assessment Period"
            value={periodFilter}
            onChange={(e) => setPeriodFilter(e.target.value)}
            className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-1.5 text-xs text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-200"
          >
            <option value="">All Assessment Periods</option>
            {opts.assessment_periods.map((period) => (
              <option key={period} value={period}>
                {period}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-1.5 text-xs text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-200"
          >
            <option value="">All Statuses</option>
            {opts.statuses.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Primary KPI Row (4 Cards max per row + Test Results panel below) */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          href="/evidence?status=Requested"
          className="rounded-xl border border-[#E5E7EB] bg-white p-5 transition hover:border-amber-500/40 dark:border-slate-800 dark:bg-obsidian-900"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Outstanding Requests
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-amber-600 dark:text-amber-400">
            {kpis.outstanding_requests}
          </p>
          <p className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
            Awaiting owner artifact upload
          </p>
        </Link>

        <Link
          href="/evidence"
          className="rounded-xl border border-[#E5E7EB] bg-white p-5 transition hover:border-rose-500/40 dark:border-slate-800 dark:bg-obsidian-900"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Expired / Rejected Evidence
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-rose-600 dark:text-rose-400">
            {kpis.expired_or_rejected_evidence}
          </p>
          <p className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
            Includes EV-014 Expired &amp; EV-019 v1
          </p>
        </Link>

        <Link
          href="/findings"
          className="rounded-xl border border-[#E5E7EB] bg-white p-5 transition hover:border-amber-500/40 dark:border-slate-800 dark:bg-obsidian-900"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Open Findings (CAPA)
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-50">
            {kpis.open_findings}
          </p>
          <p className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
            Open, Reopened &amp; Pending Verify
          </p>
        </Link>

        <Link
          href="/findings"
          className="rounded-xl border border-[#E5E7EB] bg-white p-5 transition hover:border-rose-500/40 dark:border-slate-800 dark:bg-obsidian-900"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Overdue Corrective Actions
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-rose-600 dark:text-rose-400">
            {kpis.overdue_capas}
          </p>
          <p className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
            Past due date (includes FND-04)
          </p>
        </Link>
      </section>

      {/* Two Balanced Summary Panels */}
      <section className="grid gap-6 lg:grid-cols-2">
        {/* Panel 1: Decoupled Control Test Results Breakdown */}
        <div className="rounded-xl border border-[#E5E7EB] bg-white p-5 dark:border-slate-800 dark:bg-obsidian-900">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Control Test Results (Decoupled Effectiveness)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Accepted evidence never auto-promotes controls to Effective ({kpis.total_controls} controls).
              </p>
            </div>
            <Link
              href="/testing"
              className="font-mono text-[11px] font-medium text-emerald-700 hover:underline dark:text-emerald-400"
            >
              Open /testing →
            </Link>
          </div>

          <div className="mt-4 flex h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-obsidian-800">
            <div
              style={{ width: `${pct(kpis.controls_effective)}%` }}
              className="bg-emerald-500"
              title={`Effective: ${kpis.controls_effective}`}
            />
            <div
              style={{ width: `${pct(kpis.controls_ineffective)}%` }}
              className="bg-rose-500"
              title={`Ineffective: ${kpis.controls_ineffective}`}
            />
            <div
              style={{ width: `${pct(kpis.controls_not_assessed)}%` }}
              className="bg-slate-400 dark:bg-slate-600"
              title={`Not Assessed: ${kpis.controls_not_assessed}`}
            />
          </div>

          <div className="mt-4 grid grid-cols-3 gap-3 text-xs">
            <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3 dark:border-slate-800 dark:bg-obsidian-950">
              <StatusPill value="Effective" />
              <p className="mt-2 font-mono text-lg font-semibold text-slate-900 dark:text-slate-100">
                {kpis.controls_effective}
              </p>
            </div>
            <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3 dark:border-slate-800 dark:bg-obsidian-950">
              <StatusPill value="Ineffective" />
              <p className="mt-2 font-mono text-lg font-semibold text-slate-900 dark:text-slate-100">
                {kpis.controls_ineffective}
              </p>
            </div>
            <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3 dark:border-slate-800 dark:bg-obsidian-950">
              <StatusPill value="Not Assessed" />
              <p className="mt-2 font-mono text-lg font-semibold text-slate-900 dark:text-slate-100">
                {kpis.controls_not_assessed}
              </p>
            </div>
          </div>
        </div>

        {/* Panel 2: Automated Notification Dispatches */}
        <div className="rounded-xl border border-[#E5E7EB] bg-white p-5 dark:border-slate-800 dark:bg-obsidian-900">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Bell className="h-4 w-4 text-emerald-500" />
              Automated Notification Matrix Log
            </h2>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              Admin · Owner · Submitter
            </span>
          </div>

          <div className="mt-3 space-y-2.5">
            {data.recent_notifications.slice(0, 4).map((notif) => (
              <div
                key={notif.id}
                className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3 text-xs dark:border-slate-800 dark:bg-obsidian-950"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                    {notif.trigger_type}
                  </span>
                  <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                    {notif.related_entity_id}
                  </span>
                </div>
                <p className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                  {notif.subject}
                </p>
                <p className="mt-0.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                  To: {notif.recipients.join(", ")}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Needs Attention Priority Table (max 5 columns) */}
      <section className="rounded-xl border border-[#E5E7EB] bg-white dark:border-slate-800 dark:bg-obsidian-900">
        <div className="flex items-center justify-between border-b border-[#E5E7EB] px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-500" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Controls &amp; Evidence Posture Snapshot
            </h2>
          </div>
          <Link
            href="/controls"
            className="font-mono text-[11px] font-medium text-emerald-700 hover:underline dark:text-emerald-400"
          >
            View all {kpis.total_controls} controls →
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E5E7EB] bg-[#FAFAFA] font-mono text-[11px] text-slate-500 dark:border-slate-800 dark:bg-obsidian-950 dark:text-slate-400">
              <tr>
                <th className="px-5 py-3">Control</th>
                <th className="px-5 py-3">NIST CSF 2.0</th>
                <th className="px-5 py-3">Owner</th>
                <th className="px-5 py-3">Evidence Status</th>
                <th className="px-5 py-3">Control Effectiveness</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB] dark:divide-slate-800">
              {data.controls.slice(0, 6).map((ctl) => (
                <tr key={ctl.id} className="hover:bg-slate-50/80 dark:hover:bg-obsidian-850/60">
                  <td className="px-5 py-3">
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {ctl.id}
                    </span>{" "}
                    <span className="text-slate-700 dark:text-slate-300">{ctl.title}</span>
                  </td>
                  <td className="px-5 py-3 font-mono text-slate-600 dark:text-slate-300">
                    {ctl.nist_csf_code}
                  </td>
                  <td className="px-5 py-3 text-slate-600 dark:text-slate-300">
                    {ctl.owner_name}
                  </td>
                  <td className="px-5 py-3">
                    <StatusPill value={ctl.evidence_status} />
                  </td>
                  <td className="px-5 py-3">
                    <StatusPill value={ctl.effectiveness_status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Non-Certification Notice on Dashboard */}
      <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-50/70 p-3.5 text-xs text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <p className="leading-relaxed">
          <strong>Assurance Support Notice:</strong> RemediateHQ supports compliance assurance and
          audit readiness for PayBridge NG and does not automatically certify an organization.
          Accepted evidence does not mark any control Effective until tested independently.
        </p>
      </div>
    </div>
  );
}
