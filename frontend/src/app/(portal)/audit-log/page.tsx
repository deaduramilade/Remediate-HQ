"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertCircle, Loader2, Lock, ScrollText } from "lucide-react";
import { usePortalSession } from "@/components/auth/PortalSessionProvider";
import { StatusPill } from "@/components/ui/StatusPill";
import { fetchAuditLogs, GrcApiError } from "@/lib/grc-client";
import type { AuditLogRead } from "@/types/grc";

export default function AuditLogPage() {
  const { session } = usePortalSession();
  const [logs, setLogs] = useState<AuditLogRead[]>([]);
  const [actionFilter, setActionFilter] = useState("");
  const [targetFilter, setTargetFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setError(null);
    try {
      const items = await fetchAuditLogs({
        action: actionFilter || undefined,
        target_type: targetFilter || undefined,
      });
      setLogs(items);
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Failed to load audit log.");
    } finally {
      setLoading(false);
    }
  }, [session, actionFilter, targetFilter]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-[#E5E7EB] bg-white p-4 sm:flex-row sm:items-center sm:p-6 dark:border-slate-800 dark:bg-obsidian-900">
        <div>
          <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            <ScrollText className="h-3.5 w-3.5" />
            Append-Only Immutable Activity Trail ({logs.length} Events)
          </div>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            Security &amp; Compliance Audit Log
          </h1>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Read-only ledger capturing evidence rejections, CAPA closures/reopens, Admin overrides,
            session revocations, report exports, and{" "}
            <span className="font-mono">ATTACHMENT_ACCESS_DENIED</span> (403) events.
          </p>
        </div>

        <span className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-1 font-mono text-[11px] text-slate-600 sm:self-auto dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-300">
          <Lock className="h-3 w-3 text-emerald-500" />
          UPDATE / DELETE Revoked
        </span>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-[#E5E7EB] bg-white p-4 sm:flex sm:flex-wrap sm:gap-3 dark:border-slate-800 dark:bg-obsidian-900">
        <select
          aria-label="Filter by Action"
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="w-full max-w-full rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-1.5 font-mono text-xs text-slate-800 sm:w-auto dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-200"
        >
          <option value="">All Actions</option>
          <option value="ATTACHMENT_ACCESS_DENIED">ATTACHMENT_ACCESS_DENIED</option>
          <option value="ATTACHMENT_DOWNLOAD_AUTHORIZED">ATTACHMENT_DOWNLOAD_AUTHORIZED</option>
          <option value="EVIDENCE_REJECTED">EVIDENCE_REJECTED</option>
          <option value="EVIDENCE_VERSION_SUBMITTED">EVIDENCE_VERSION_SUBMITTED</option>
          <option value="CONTROL_EFFECTIVENESS_TESTED">CONTROL_EFFECTIVENESS_TESTED</option>
          <option value="FINDING_VERIFIED_CLOSED">FINDING_VERIFIED_CLOSED</option>
          <option value="FINDING_REOPENED">FINDING_REOPENED</option>
          <option value="ADMIN_OWNER_OVERRIDE">ADMIN_OWNER_OVERRIDE</option>
          <option value="SESSION_REVOKED_KILLSWITCH">SESSION_REVOKED_KILLSWITCH</option>
          <option value="REPORT_EXPORTED">REPORT_EXPORTED</option>
        </select>

        <select
          aria-label="Filter by Target Type"
          value={targetFilter}
          onChange={(e) => setTargetFilter(e.target.value)}
          className="w-full max-w-full rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-1.5 font-mono text-xs text-slate-800 sm:w-auto dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-200"
        >
          <option value="">All Entity Types</option>
          <option value="evidence_item">evidence_item</option>
          <option value="evidence_version">evidence_version</option>
          <option value="control">control</option>
          <option value="finding">finding</option>
          <option value="user_session">user_session</option>
          <option value="report">report</option>
        </select>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-50 p-3 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Audit Ledger Table (responsive across mobile, tablet & widescreen) */}
      <div className="overflow-x-auto rounded-xl border border-[#E5E7EB] bg-white dark:border-slate-800 dark:bg-obsidian-900">
        {loading ? (
          <div className="flex items-center gap-2 p-6 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
            Loading immutable audit log...
          </div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E5E7EB] bg-[#FAFAFA] font-mono text-[11px] text-slate-500 dark:border-slate-800 dark:bg-obsidian-950 dark:text-slate-400">
              <tr>
                <th className="hidden px-3 py-3 lg:table-cell sm:px-5">Timestamp (WAT)</th>
                <th className="hidden px-3 py-3 md:table-cell sm:px-5">Actor &amp; Role</th>
                <th className="hidden px-3 py-3 sm:table-cell sm:px-5">Action</th>
                <th className="hidden px-3 py-3 xl:table-cell sm:px-5">Entity</th>
                <th className="px-3 py-3 sm:px-5">Event &amp; Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB] dark:divide-slate-800">
              {logs.map((entry) => {
                const isAlertAction =
                  entry.action.includes("DENIED") ||
                  entry.action.includes("REJECTED") ||
                  entry.action.includes("REOPENED") ||
                  entry.action.includes("KILLSWITCH");
                const pillClass = `inline-flex rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                  isAlertAction
                    ? "border-rose-500/30 bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
                    : "border-[#E5E7EB] bg-[#FAFAFA] text-slate-700 dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-200"
                }`;

                return (
                  <tr key={entry.id} className="hover:bg-slate-50/70 dark:hover:bg-obsidian-850/60">
                    <td className="hidden px-3 py-3 font-mono text-[11px] text-slate-500 lg:table-cell sm:px-5 dark:text-slate-400">
                      {new Date(entry.created_at).toLocaleString()}
                    </td>
                    <td className="hidden px-3 py-3 md:table-cell sm:px-5">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {entry.actor_name}
                      </div>
                      <div className="font-mono text-[10px] text-slate-500">{entry.actor_role}</div>
                    </td>
                    <td className="hidden px-3 py-3 sm:table-cell sm:px-5">
                      <StatusPill
                        value={
                          entry.action.includes("DENIED") || entry.action.includes("REJECTED") || entry.action.includes("REOPENED")
                            ? "Rejected"
                            : entry.action.includes("CLOSED") || entry.action.includes("AUTHORIZED")
                              ? "Accepted"
                              : "Submitted"
                        }
                        className="hidden"
                      />
                      <span className={pillClass}>{entry.action}</span>
                    </td>
                    <td className="hidden px-3 py-3 font-mono text-[11px] text-slate-700 xl:table-cell sm:px-5 dark:text-slate-300">
                      {entry.target_type}:{entry.target_id}
                    </td>
                    <td className="px-3 py-3 sm:px-5">
                      <div className="mb-1.5 sm:hidden">
                        <span className={pillClass}>{entry.action}</span>
                      </div>
                      <p className="break-words text-slate-700 dark:text-slate-200">
                        {entry.summary}
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-x-2 gap-y-0.5 font-mono text-[10px] text-slate-500 xl:hidden dark:text-slate-400">
                        <span className="md:hidden">
                          {entry.actor_name} ({entry.actor_role}) ·
                        </span>
                        <span>
                          {entry.target_type}:{entry.target_id}
                        </span>
                        <span className="lg:hidden">
                          · {new Date(entry.created_at).toLocaleString()}
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

