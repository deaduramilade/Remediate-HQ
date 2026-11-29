"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ChevronDown, ChevronRight, Clock, History, Loader2, Shield } from "lucide-react";
import { fetchAdminAttendance, GrcApiError } from "@/lib/grc-client";
import type { AdminAttendanceResponse } from "@/types/grc";

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export function AdminAttendanceLogCard() {
  const [data, setData] = useState<AdminAttendanceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const loadAttendance = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAdminAttendance();
      setData(res);
      if (res.entries.length > 0) {
        setExpandedId((prev) => prev ?? res.entries[0].session_id);
      }
    } catch (err) {
      setError(
        err instanceof GrcApiError ? err.message : "Failed to load attendance ledger."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAttendance();
  }, [loadAttendance]);

  return (
    <section className="space-y-4 rounded-xl border border-[#E5E7EB] bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-obsidian-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            <History className="h-3.5 w-3.5" />
            Private · Admin Login Attendance Log
          </div>
          <h2 className="mt-0.5 text-sm font-semibold text-slate-900 sm:text-base dark:text-slate-100">
            Your Session Attendance, Hours &amp; Key Actions
          </h2>
        </div>

        {data && (
          <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
            <span className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-2.5 py-1 text-slate-700 dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-200">
              {data.total_sessions} session(s)
            </span>
            <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 font-semibold text-emerald-700 dark:text-emerald-300">
              <Clock className="h-3.5 w-3.5" />
              {data.total_worked_hours.toFixed(2)}h active ({formatDuration(data.total_worked_seconds)})
            </span>
          </div>
        )}
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-6 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
          Loading attendance ledger...
        </div>
      ) : error ? (
        <div className="rounded-lg border border-rose-500/30 bg-rose-50 p-3 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
          {error}
        </div>
      ) : !data || data.entries.length === 0 ? (
        <p className="py-4 text-xs text-slate-500 dark:text-slate-400">
          No recorded login sessions found yet.
        </p>
      ) : (
        <div className="space-y-2.5">
          {data.entries.slice(0, 12).map((entry) => {
            const expanded = expandedId === entry.session_id;
            const statusTone =
              entry.status === "active"
                ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                : entry.status === "locked"
                  ? "border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                  : "border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-400";

            return (
              <div
                key={entry.session_id}
                className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] dark:border-slate-800 dark:bg-obsidian-950"
              >
                <button
                  type="button"
                  onClick={() =>
                    setExpandedId(expanded ? null : entry.session_id)
                  }
                  className="flex w-full flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    {expanded ? (
                      <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                    ) : (
                      <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {new Date(entry.login_at).toLocaleString()}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium ${statusTone}`}
                        >
                          {entry.status}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {entry.auth_provider} · {entry.device_summary}
                        {entry.client_ip ? ` · ${entry.client_ip}` : ""}
                        {entry.logout_at
                          ? ` · Out: ${new Date(entry.logout_at).toLocaleTimeString()}`
                          : ""}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 font-mono text-[11px]">
                    <span className="rounded-md border border-[#E5E7EB] bg-white px-2 py-0.5 text-slate-700 dark:border-slate-700 dark:bg-obsidian-900 dark:text-slate-200">
                      Work: {formatDuration(entry.worked_seconds)}
                    </span>
                    <span className="hidden text-slate-500 sm:inline dark:text-slate-400">
                      Span: {formatDuration(entry.wall_duration_seconds)}
                    </span>
                  </div>
                </button>

                {expanded && (
                  <div className="border-t border-[#E5E7EB] px-3.5 py-3 text-xs dark:border-slate-800">
                    <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <Shield className="h-3 w-3 text-emerald-500" />
                      Key Actions Taken During Session ({entry.key_actions.length})
                    </div>
                    {entry.key_actions.length === 0 ? (
                      <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                        No audited workflow mutations recorded inside this session window.
                      </p>
                    ) : (
                      <ul className="mt-2 space-y-1.5">
                        {entry.key_actions.map((act, i) => (
                          <li
                            key={`${act.action}-${act.target_id}-${i}`}
                            className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 dark:border-slate-800 dark:bg-obsidian-900"
                          >
                            <span className="text-[11px] text-slate-700 dark:text-slate-300">
                              <span className="mr-1.5 font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                                {act.action}
                              </span>
                              {act.summary}
                            </span>
                            <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                              {new Date(act.created_at).toLocaleTimeString()}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
