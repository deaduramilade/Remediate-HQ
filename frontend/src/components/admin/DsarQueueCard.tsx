"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  Loader2,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import {
  decideDsarExportRequest,
  fetchAdminDsarQueue,
  GrcApiError,
} from "@/lib/grc-client";
import type { AdminDsarQueueResponse } from "@/types/grc";

export function DsarQueueCard() {
  const [queue, setQueue] = useState<AdminDsarQueueResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectDrafts, setRejectDrafts] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAdminDsarQueue();
      setQueue(res);
      setError(null);
    } catch (err) {
      setError(
        err instanceof GrcApiError ? err.message : "Unable to load DSAR queue."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  async function handleApproveRelease(requestId: string) {
    setBusyId(requestId);
    setError(null);
    setNotice(null);
    try {
      const updated = await decideDsarExportRequest(requestId, {
        decision: "APPROVE_RELEASE",
      });
      setNotice(
        `Approved & released zipped data export (.zip) to ${updated.user_name}'s email (${updated.user_email}) and Dashboard. Daily reminders are active for 7 days until collected.`
      );
      await loadQueue();
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Failed to approve data release.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleReject(requestId: string) {
    const reason = (rejectDrafts[requestId] || "").trim();
    if (!reason) {
      setError("Enter a rejection reason before rejecting a DSAR request.");
      return;
    }
    setBusyId(requestId);
    setError(null);
    setNotice(null);
    try {
      const updated = await decideDsarExportRequest(requestId, {
        decision: "REJECT",
        reason,
      });
      setNotice(`Rejected DSAR request for ${updated.user_name}.`);
      await loadQueue();
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Failed to reject DSAR request.");
    } finally {
      setBusyId(null);
    }
  }

  const pendingCount = (queue?.requests ?? []).filter(
    (r) => r.status === "PENDING_APPROVAL"
  ).length;

  return (
    <section className="rounded-xl border border-[#E5E7EB] bg-white p-5 dark:border-slate-800 dark:bg-obsidian-900">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#E5E7EB] pb-3.5 dark:border-slate-800">
        <div>
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            <ShieldCheck className="h-3.5 w-3.5" />
            Data Privacy &amp; DSAR Release Queue (7-Day Window · Daily Reminders)
            {queue && !queue.can_approve && (
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 text-[10px] text-slate-600 dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-300">
                <Eye className="h-3 w-3" />
                Read-Only Admin View
              </span>
            )}
          </div>
          <h2 className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
            Super-Admin &amp; DPO Data Release Governance ({pendingCount} Pending)
          </h2>
          {queue && queue.dpo_users.length > 0 && (
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Designated DPO(s):{" "}
              <span className="font-medium text-slate-800 dark:text-slate-200">
                {queue.dpo_users.map((d) => `${d.full_name} (${d.role})`).join(", ")}
              </span>
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => void loadQueue()}
          disabled={loading}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-200"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="mt-3 flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-50 p-3 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="mt-3 flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-900 dark:text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{notice}</span>
        </div>
      )}

      <div className="mt-4 space-y-2.5">
        {loading ? (
          <div className="flex items-center gap-2 py-6 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
            Loading DSAR requests...
          </div>
        ) : !queue || queue.requests.length === 0 ? (
          <p className="rounded-lg border border-dashed border-[#E5E7EB] p-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            No Data Export or Erasure requests submitted yet.
          </p>
        ) : (
          queue.requests.map((req) => (
            <div
              key={req.id}
              className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-3.5 text-xs dark:border-slate-800 dark:bg-obsidian-950/80"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {req.user_name}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">
                      {req.user_email}
                    </span>
                    <span className="rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {req.request_type.replace(/_/g, " ")}
                    </span>
                  </div>
                  <p className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                    Verified via {req.verified_method} · Requested{" "}
                    {new Date(req.requested_at).toLocaleString()}
                    {req.approved_by_name ? ` · Decided by ${req.approved_by_name}` : ""}
                  </p>
                  {req.status === "APPROVED_RELEASED" && req.days_remaining !== null && (
                    <p className="inline-flex items-center gap-1 font-mono text-[10px] text-amber-700 dark:text-amber-300">
                      <Clock className="h-3 w-3" />
                      {req.days_remaining}d left of 7-day release · {req.reminder_count} daily reminder(s) sent
                    </p>
                  )}
                  {req.downloaded_at && (
                    <p className="font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
                      Collected on {new Date(req.downloaded_at).toLocaleString()} (reminders stopped)
                    </p>
                  )}
                </div>

                <span
                  className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                    req.status === "PENDING_APPROVAL"
                      ? "border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                      : req.status === "APPROVED_RELEASED" || req.status === "DOWNLOADED" || req.status === "COMPLETED"
                        ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                        : "border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                  }`}
                >
                  {req.status.replace(/_/g, " ")}
                </span>
              </div>

              {req.status === "PENDING_APPROVAL" && queue.can_approve && (
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#E5E7EB] pt-3 dark:border-slate-800">
                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={() => void handleApproveRelease(req.id)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 text-xs font-semibold text-obsidian-950 hover:bg-emerald-400 disabled:opacity-50"
                  >
                    {busyId === req.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )}
                    Approve &amp; Release Data (.zip)
                  </button>
                  <input
                    type="text"
                    value={rejectDrafts[req.id] || ""}
                    onChange={(e) =>
                      setRejectDrafts((prev) => ({ ...prev, [req.id]: e.target.value }))
                    }
                    placeholder="Rejection reason (if declining)..."
                    className="h-8 flex-1 min-w-[180px] rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-obsidian-900 dark:text-slate-200"
                  />
                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={() => void handleReject(req.id)}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-500/35 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:text-rose-300 dark:hover:bg-rose-500/10"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Reject
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </section>
  );
}
