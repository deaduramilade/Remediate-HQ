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
  Mail,
  Send,
  ShieldAlert,
} from "lucide-react";
import { usePortalSession } from "@/components/auth/PortalSessionProvider";
import { StatusPill } from "@/components/ui/StatusPill";
import {
  downloadComplianceReport,
  emailComplianceReport,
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
  const [emailPanelOpen, setEmailPanelOpen] = useState(false);
  const [emailFormat, setEmailFormat] = useState<"pdf" | "csv">("pdf");
  const [emailRecipient, setEmailRecipient] = useState("");
  const [emailNote, setEmailNote] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isPrivileged =
    session?.user.role === "ADMIN" || session?.user.role === "SUPER_ADMIN";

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

  async function handleEmailReport(e: React.FormEvent) {
    e.preventDefault();
    if (exporting !== null) return;
    setExporting(`email-${emailFormat}`);
    setError(null);
    setFeedback(null);
    try {
      const res = await emailComplianceReport({
        type: reportTab,
        format: emailFormat,
        owner_id: ownerFilter || undefined,
        assessment_period: periodFilter || undefined,
        status: statusFilter || undefined,
        recipient_email: isPrivileged && emailRecipient ? emailRecipient : undefined,
        note: emailNote.trim() || undefined,
      });
      setFeedback(res.message);
      setEmailNote("");
      setEmailPanelOpen(false);
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Failed to email report.");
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
            Live Parity Exports
          </div>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            Reports &amp; Evidence Index
          </h1>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            CSV and PDF exports reconcile 100% with live dashboard totals.
          </p>
        </div>

        <div className="grid w-full grid-cols-3 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
          <button
            type="button"
            disabled={exporting !== null || loading}
            onClick={() => void handleExport("csv")}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-100"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            CSV
          </button>
          <button
            type="button"
            disabled={exporting !== null || loading}
            onClick={() => void handleExport("pdf")}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
          >
            <Download className="h-3.5 w-3.5" />
            PDF
          </button>
          <button
            type="button"
            disabled={exporting !== null || loading}
            onClick={() => setEmailPanelOpen((prev) => !prev)}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-500/20 disabled:opacity-50 dark:text-emerald-300"
          >
            <Mail className="h-3.5 w-3.5" />
            Email
          </button>
        </div>
      </div>

      {emailPanelOpen && (
        <form
          onSubmit={handleEmailReport}
          className="grid gap-3 rounded-xl border border-emerald-500/35 bg-emerald-500/[0.04] p-4 text-xs sm:grid-cols-12 dark:border-emerald-500/25 dark:bg-emerald-950/20"
        >
          <div className="sm:col-span-2">
            <label className="block font-mono text-[10px] uppercase text-slate-500">Format</label>
            <select
              value={emailFormat}
              onChange={(e) => setEmailFormat(e.target.value as "pdf" | "csv")}
              className="mt-1 h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-obsidian-950"
            >
              <option value="pdf">PDF</option>
              <option value="csv">CSV</option>
            </select>
          </div>
          <div className="sm:col-span-4">
            <label className="block font-mono text-[10px] uppercase text-slate-500">
              Recipient
            </label>
            {isPrivileged ? (
              <select
                value={emailRecipient}
                onChange={(e) => setEmailRecipient(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-obsidian-950"
              >
                <option value="">My Email ({session?.user.email})</option>
                {data?.filter_options.owners.map((u) => (
                  <option key={u.id} value={u.email}>
                    {u.full_name} ({u.email})
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                readOnly
                value={session?.user.email || ""}
                className="mt-1 h-9 w-full rounded-lg border border-[#E5E7EB] bg-slate-100 px-2.5 font-mono text-[11px] text-slate-600 dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-400"
              />
            )}
          </div>
          <div className="sm:col-span-4">
            <label className="block font-mono text-[10px] uppercase text-slate-500">
              Optional Note
            </label>
            <input
              type="text"
              maxLength={240}
              value={emailNote}
              onChange={(e) => setEmailNote(e.target.value)}
              placeholder="e.g., Q4 audit pack for review"
              className="mt-1 h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-obsidian-950"
            />
          </div>
          <div className="flex items-end sm:col-span-2">
            <button
              type="submit"
              disabled={exporting !== null}
              className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
            >
              {exporting?.startsWith("email-") ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              Send
            </button>
          </div>
        </form>
      )}

      {/* Filters */}
      <section className="flex flex-col justify-between gap-3 rounded-xl border border-[#E5E7EB] bg-white p-4 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-obsidian-900">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
          <Filter className="h-4 w-4 text-emerald-500" />
          <span>Report Filters</span>
        </div>

        <div className="grid w-full flex-1 gap-2.5 sm:grid-cols-3">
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
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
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
          <strong>Assurance Disclaimer:</strong> Generated from synthetic PayBridge NG (NIST CSF
          2.0) records for audit readiness. Exports do <strong>not</strong> grant regulatory
          certification.
        </p>
      </div>
    </div>
  );
}
