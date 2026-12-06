"use client";

import React from "react";
import { Laptop, Loader2, PowerOff, RefreshCw } from "lucide-react";
import type { SessionInfoResponse, UserSessionSummaryRead } from "@/types/grc";

interface ActiveSessionsPanelProps {
  session: SessionInfoResponse;
  sessions: UserSessionSummaryRead[];
  loading: boolean;
  revokingId: string | null;
  onRefresh: () => void;
  onRevoke: (item: UserSessionSummaryRead) => void;
}

function formatShortRemaining(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
}

export function ActiveSessionsPanel({
  session,
  sessions,
  loading,
  revokingId,
  onRefresh,
  onRevoke,
}: ActiveSessionsPanelProps) {
  return (
    <section className="overflow-x-auto rounded-xl border border-[#E5E7EB] bg-white dark:border-slate-800 dark:bg-obsidian-900">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] px-4 py-3.5 sm:px-5 sm:py-4 dark:border-slate-800">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <Laptop className="h-4 w-4 text-emerald-500" />
            Your Login Sessions ({sessions.length} Total)
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Strict non-sliding limits ({session.lock_policy_minutes}m Turnstile check ·{" "}
            {session.ttl_policy_hours}h max cap).
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-200"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 p-6 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
          Loading your login sessions...
        </div>
      ) : (
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#E5E7EB] bg-[#FAFAFA] font-mono text-[11px] text-slate-500 dark:border-slate-800 dark:bg-obsidian-950">
            <tr>
              <th className="px-3 py-3 sm:px-5">Device &amp; Route</th>
              <th className="hidden px-3 py-3 md:table-cell sm:px-5">Created / Expires</th>
              <th className="hidden px-3 py-3 md:table-cell sm:px-5">Lock Window</th>
              <th className="px-3 py-3 sm:px-5">Status</th>
              <th className="px-3 py-3 sm:px-5">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E5E7EB] dark:divide-slate-800">
            {sessions.map((item) => (
              <tr key={item.session_id}>
                <td className="px-3 py-3 sm:px-5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {item.device_summary}
                    </span>
                    <span className="font-mono text-[10px] text-slate-500">
                      ({item.auth_provider})
                    </span>
                    {item.is_current && (
                      <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                        CURRENT
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    Route: {item.current_route || "/dashboard"}
                    {item.client_ip ? ` · IP: ${item.client_ip}` : ""}
                  </p>
                  <p className="mt-0.5 font-mono text-[10px] text-slate-500 md:hidden dark:text-slate-400">
                    Started {new Date(item.created_at).toLocaleString()} · Left{" "}
                    {formatShortRemaining(item.remaining_seconds)}
                  </p>
                </td>
                <td className="hidden px-3 py-3 font-mono md:table-cell sm:px-5">
                  <div className="text-slate-800 dark:text-slate-200">
                    {new Date(item.created_at).toLocaleString()}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {item.is_revoked
                      ? "Ended"
                      : `Ends in ${formatShortRemaining(item.remaining_seconds)} (${item.ttl_policy_hours}h max)`}
                  </div>
                </td>
                <td className="hidden px-3 py-3 font-mono md:table-cell sm:px-5">
                  {item.is_revoked
                    ? "—"
                    : item.is_locked
                      ? "Locked (Turnstile)"
                      : `${Math.floor(item.lock_remaining_seconds / 60)}m / ${item.lock_policy_minutes}m`}
                </td>
                <td className="px-3 py-3 sm:px-5">
                  <span
                    className={`inline-flex rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium ${
                      item.is_revoked
                        ? "border-rose-500/30 bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
                        : item.is_locked
                          ? "border-amber-500/30 bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300"
                          : "border-emerald-500/30 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
                    }`}
                  >
                    {item.is_revoked ? "Revoked / Expired" : item.is_locked ? "Locked" : "Active"}
                  </span>
                </td>
                <td className="px-3 py-3 sm:px-5">
                  {!item.is_revoked && (
                    <button
                      type="button"
                      disabled={revokingId === item.session_id}
                      onClick={() => onRevoke(item)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-50 px-2.5 py-1 font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50 dark:bg-rose-500/10 dark:text-rose-300"
                    >
                      {revokingId === item.session_id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <PowerOff className="h-3 w-3" />
                      )}
                      {item.is_current ? "Sign Out" : "Revoke"}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
