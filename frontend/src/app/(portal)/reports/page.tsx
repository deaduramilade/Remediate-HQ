"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  Loader2,
  ShieldAlert,
} from "lucide-react";
import { usePortalSession } from "@/components/auth/PortalSessionProvider";
import { StatusPill } from "@/components/ui/StatusPill";
import {
  downloadComplianceReport,
  fetchDashboardSummary,
  GrcApiError,
} from "@/lib/grc-client";
import type { DashboardSummaryResponse } from "@/types/grc";

export default function ReportsPage() {
  const { session } = usePortalSession();
  const [data, setData] = useState<DashboardSummaryResponse | null>(null);
  const [reportTab, setReportTab] = useState<"assurance_report" | "evidence_index">(
    "assurance_report"
  );
  const [ownerFilter, setOwnerFilter] = useState("");
  const [periodFilter, setPeriodFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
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
      setError(err instanceof GrcApiError ? err.message : "Failed to load report totals.");
    } finally {
      setLoading(false);
    }
  }, [session, ownerFilter, periodFilter, statusFilter]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  async function handleExport(format: "csv" | "pdf") {
    setExporting(`${reportTab}-${format}`);
    setError(null);
    setFeedback(null);
    try {
      const { filename } = await downloadComplianceReport({
        type: reportTab,
        format,
        owner_id: ownerFilter || undefined,
        assessment_period: periodFilter || undefined,
        status: statusFilter || undefined,
      });
      setFeedback(`Exported ${filename} directly from live filtered records.`);
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Export failed.");
    } finally {
      setExporting(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-[#E5E7EB] bg-white p-4 sm:flex-row sm:items-center sm:p-6 dark:border-slate-800 dark:bg-obsidian-900">
        <div>
          <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            <BarChart3 className="h-3.5 w-3.5" />
            100% Live Record Parity Exports
          </div>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            Evidence Index &amp; Compliance Assurance Reports
          </h1>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Generated from the single-source aggregation engine so exported CSV &amp; PDF totals
            reconcile identically with live dashboard KPIs.
          </p>
        </div>

        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
          <button
            type="button"
            disabled={exporting !== null || loading}
            onClick={() => void handleExport("csv")}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-100"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            Export CSV
          </button>
          <button
            type="button"
            disabled={exporting !== null || loading}
            onClick={() => void handleExport("pdf")}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
          >
            <Download className="h-3.5 w-3.5" />
            Export PDF
          </button>
        </div>
      </div>

      {/* Filters */}
      <section className="flex flex-col justify-between gap-3 rounded-xl border border-[#E5E7EB] bg-white p-4 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-obsidian-900">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
          <Filter className="h-4 w-4 text-emerald-500" />
          <span>Report Filters</span>
        </div>

        <div className="grid w-full flex-1 gap-2.5 sm:max-w-2xl sm:grid-cols-3">
          <select
            aria-label="Filter report by owner"
            value={ownerFilter}
            onChange={(e) => setOwnerFilter(e.target.value)}
            className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-200"
          >
            <option value="">All Owners</option>
            {data?.filter_options.owners.map((u) => (
              <option key={u.id} value={u.id}>
                {u.full_name} ({u.role})
              </option>
            ))}
          </select>

          <select
            aria-label="Filter report by period"
            value={periodFilter}
            onChange={(e) => setPeriodFilter(e.target.value)}
            className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-200"
          >
            <option value="">All Assessment Periods</option>
            {data?.filter_options.assessment_periods.map((period) => (
              <option key={period} value={period}>
                {period}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter report by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-200"
          >
            <option value="">All Statuses</option>
            {data?.filter_options.statuses.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>
      </section>

      {feedback && (
        <div className="flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-50 p-3 text-xs text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{feedback}</span>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-50 p-3 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Report Type Tabs */}
      <div className="grid w-full grid-cols-1 gap-1 rounded-xl border border-[#E5E7EB] bg-white p-1 sm:inline-flex sm:w-auto dark:border-slate-800 dark:bg-obsidian-900">
        <button
          type="button"
          onClick={() => setReportTab("assurance_report")}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition sm:py-1.5 ${
            reportTab === "assurance_report"
              ? "bg-slate-900 text-white dark:bg-emerald-500/15 dark:text-emerald-300"
              : "text-slate-600 hover:text-slate-900 dark:text-slate-400"
          }`}
        >
          <FileText className="h-3.5 w-3.5" />
          Assurance Report ({data?.controls.length ?? 0} Controls)
        </button>
        <button
          type="button"
          onClick={() => setReportTab("evidence_index")}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition sm:py-1.5 ${
            reportTab === "evidence_index"
              ? "bg-slate-900 text-white dark:bg-emerald-500/15 dark:text-emerald-300"
              : "text-slate-600 hover:text-slate-900 dark:text-slate-400"
          }`}
        >
          <FileSpreadsheet className="h-3.5 w-3.5" />
          Evidence Index ({data?.evidence_items.length ?? 0} Items)
        </button>
      </div>

      {/* Live Reconciliation KPI Strip */}
      {data && (
        <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-[#E5E7EB] bg-white p-4 dark:border-slate-800 dark:bg-obsidian-900">
            <p className="text-[11px] text-slate-500">Total Controls / Effective</p>
            <p className="mt-1 font-mono text-lg font-semibold">
              {data.kpis.total_controls} /{" "}
              <span className="text-emerald-600 dark:text-emerald-400">
                {data.kpis.controls_effective}
              </span>
            </p>
          </div>
          <div className="rounded-xl border border-[#E5E7EB] bg-white p-4 dark:border-slate-800 dark:bg-obsidian-900">
            <p className="text-[11px] text-slate-500">Ineffective / Not Assessed</p>
            <p className="mt-1 font-mono text-lg font-semibold">
              <span className="text-rose-600 dark:text-rose-400">
                {data.kpis.controls_ineffective}
              </span>{" "}
              / {data.kpis.controls_not_assessed}
            </p>
          </div>
          <div className="rounded-xl border border-[#E5E7EB] bg-white p-4 dark:border-slate-800 dark:bg-obsidian-900">
            <p className="text-[11px] text-slate-500">Outstanding / Expired+Rejected</p>
            <p className="mt-1 font-mono text-lg font-semibold">
              {data.kpis.outstanding_requests} /{" "}
              <span className="text-rose-600 dark:text-rose-400">
                {data.kpis.expired_or_rejected_evidence}
              </span>
            </p>
          </div>
          <div className="rounded-xl border border-[#E5E7EB] bg-white p-4 dark:border-slate-800 dark:bg-obsidian-900">
            <p className="text-[11px] text-slate-500">Open Findings / Overdue CAPAs</p>
            <p className="mt-1 font-mono text-lg font-semibold">
              {data.kpis.open_findings} /{" "}
              <span className="text-rose-600 dark:text-rose-400">
                {data.kpis.overdue_capas}
              </span>
            </p>
          </div>
        </div>
      )}

      {/* Preview Table */}
      <div className="overflow-x-auto rounded-xl border border-[#E5E7EB] bg-white dark:border-slate-800 dark:bg-obsidian-900">
        {loading || !data ? (
          <div className="flex items-center gap-2 p-6 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
            Computing report preview...
          </div>
        ) : reportTab === "assurance_report" ? (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E5E7EB] bg-[#FAFAFA] font-mono text-[11px] text-slate-500 dark:border-slate-800 dark:bg-obsidian-950 dark:text-slate-400">
              <tr>
                <th className="px-3 py-3 sm:px-5">Control</th>
                <th className="hidden px-3 py-3 md:table-cell sm:px-5">NIST CSF 2.0</th>
                <th className="hidden px-3 py-3 md:table-cell sm:px-5">Owner</th>
                <th className="px-3 py-3 sm:px-5">Evidence</th>
                <th className="px-3 py-3 sm:px-5">Effectiveness</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB] dark:divide-slate-800">
              {data.controls.map((ctl) => (
                <tr key={ctl.id}>
                  <td className="px-3 py-3 sm:px-5">
                    <div>
                      <span className="mr-2 font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                        {ctl.id}
                      </span>
                      {ctl.title}
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-slate-500 md:hidden dark:text-slate-400">
                      {ctl.nist_csf_code} · {ctl.owner_name}
                    </div>
                  </td>
                  <td className="hidden px-3 py-3 font-mono md:table-cell sm:px-5">{ctl.nist_csf_code}</td>
                  <td className="hidden px-3 py-3 md:table-cell sm:px-5">{ctl.owner_name}</td>
                  <td className="px-3 py-3 sm:px-5">
                    <StatusPill value={ctl.evidence_status} />
                  </td>
                  <td className="px-3 py-3 sm:px-5">
                    <StatusPill value={ctl.effectiveness_status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E5E7EB] bg-[#FAFAFA] font-mono text-[11px] text-slate-500 dark:border-slate-800 dark:bg-obsidian-950 dark:text-slate-400">
              <tr>
                <th className="px-3 py-3 sm:px-5">Evidence ID</th>
                <th className="hidden px-3 py-3 md:table-cell sm:px-5">Control</th>
                <th className="hidden px-3 py-3 md:table-cell sm:px-5">Owner</th>
                <th className="hidden px-3 py-3 md:table-cell sm:px-5">Period / Version</th>
                <th className="px-3 py-3 sm:px-5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB] dark:divide-slate-800">
              {data.evidence_items.map((ev) => (
                <tr key={ev.id}>
                  <td className="px-3 py-3 sm:px-5">
                    <div>
                      <span className="mr-2 font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                        {ev.id}
                      </span>
                      {ev.title}
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-slate-500 md:hidden dark:text-slate-400">
                      {ev.control_id} · {ev.owner_name} · {ev.assessment_period} · v{ev.current_version}
                    </div>
                  </td>
                  <td className="hidden px-3 py-3 font-mono md:table-cell sm:px-5">
                    {ev.control_id} · {ev.nist_csf_code}
                  </td>
                  <td className="hidden px-3 py-3 md:table-cell sm:px-5">{ev.owner_name}</td>
                  <td className="hidden px-3 py-3 font-mono text-[11px] md:table-cell sm:px-5">
                    {ev.assessment_period} · v{ev.current_version}
                  </td>
                  <td className="px-3 py-3 sm:px-5">
                    <StatusPill value={ev.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Mandatory Report Non-Certification Disclaimer */}
      <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-50/70 p-4 text-xs text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <p className="leading-relaxed">
          <strong>GRC208 Compliance Assurance Disclaimer:</strong> RemediateHQ supports structured
          control evidence management, independent effectiveness testing, and audit readiness using
          a fictitious Nigerian FinTech dataset (PayBridge NG) mapped to NIST CSF 2.0. Exported
          reports do <strong>not</strong> constitute formal regulatory certification or automatic
          compliance attestation.
        </p>
      </div>
    </div>
  );
}

