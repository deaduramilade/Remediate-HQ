"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Lock,
  RefreshCw,
  ShieldPlus,
  XCircle,
} from "lucide-react";
import {
  decideRoleUpgradeRequest,
  fetchAdminRoleRequests,
  GrcApiError,
} from "@/lib/grc-client";
import type { RoleUpgradeRequestRead } from "@/types/grc";

export function RoleUpgradeQueueCard() {
  const [requests, setRequests] = useState<RoleUpgradeRequestRead[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    try {
      setRequests(await fetchAdminRoleRequests());
      setError(null);
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Unable to load access upgrade queue.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  async function handleDecision(req: RoleUpgradeRequestRead, decision: "APPROVE" | "DECLINE") {
    const note = (notes[req.id] || "").trim();
    if (decision === "DECLINE" && !note) {
      setError("Enter a brief reason before declining a role upgrade request.");
      return;
    }
    setBusyId(req.id);
    setError(null);
    setNotice(null);
    try {
      const updated = await decideRoleUpgradeRequest(req.id, {
        decision,
        decision_note: note || undefined,
      });
      setNotice(
        decision === "APPROVE"
          ? `Promoted ${updated.user_name} to ${updated.requested_role}, refreshed their session, and notified them.`
          : `Declined ${updated.user_name}'s request for ${updated.requested_role}.`
      );
      await loadQueue();
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Failed to process decision.");
    } finally {
      setBusyId(null);
    }
  }

  const pendingCount = requests.filter((r) => r.status === "PENDING").length;

  return (
    <section className="rounded-xl border border-[#E5E7EB] bg-white p-5 dark:border-slate-800 dark:bg-obsidian-900">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] pb-3.5 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            <ShieldPlus className="h-3.5 w-3.5" />
            Role Upgrade &amp; Access Provisioning Queue ({pendingCount} Pending)
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Approving promotes the user immediately, revokes prior sessions for clean TTL clamping,
            and notifies them via Messages &amp; email.
          </p>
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
          <div className="flex items-center gap-2 py-5 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
            Loading access requests...
          </div>
        ) : requests.length === 0 ? (
          <p className="rounded-lg border border-dashed border-[#E5E7EB] p-5 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            No role upgrade requests submitted yet.
          </p>
        ) : (
          requests.map((req) => (
            <div
              key={req.id}
              className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-3.5 text-xs dark:border-slate-800 dark:bg-obsidian-950/80"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {req.user_name}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">{req.user_email}</span>
                    <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-800 dark:text-emerald-300">
                      {req.current_role} → {req.requested_role}
                    </span>
                  </div>
                  <p className="text-slate-700 dark:text-slate-300">{req.justification}</p>
                  <p className="font-mono text-[10px] text-slate-500">
                    Requested {new Date(req.created_at).toLocaleString()}
                    {req.decided_by_name ? ` · Decided by ${req.decided_by_name}` : ""}
                  </p>
                </div>
                <span
                  className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                    req.status === "APPROVED"
                      ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                      : req.status === "DECLINED"
                        ? "border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                        : "border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                  }`}
                >
                  {req.status}
                </span>
              </div>

              {req.status === "PENDING" && (
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#E5E7EB] pt-3 dark:border-slate-800">
                  {req.can_decide ? (
                    <>
                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={() => void handleDecision(req, "APPROVE")}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 text-xs font-semibold text-obsidian-950 hover:bg-emerald-400 disabled:opacity-50"
                      >
                        {busyId === req.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        Approve &amp; Promote
                      </button>
                      <input
                        type="text"
                        value={notes[req.id] || ""}
                        onChange={(e) => setNotes((p) => ({ ...p, [req.id]: e.target.value }))}
                        placeholder="Optional note (required to decline)..."
                        className="h-8 min-w-[180px] flex-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-obsidian-900 dark:text-slate-200"
                      />
                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={() => void handleDecision(req, "DECLINE")}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-500/35 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:text-rose-300 dark:hover:bg-rose-500/10"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Decline
                      </button>
                    </>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-amber-700 dark:text-amber-300">
                      <Lock className="h-3.5 w-3.5" />
                      Super-Admin approval required (or SoD self-approval blocked)
                    </span>
                  )}
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </section>
  );
}
