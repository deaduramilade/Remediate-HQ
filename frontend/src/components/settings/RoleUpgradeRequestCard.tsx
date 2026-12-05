"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertCircle, ArrowUpRight, CheckCircle2, Loader2, ShieldPlus } from "lucide-react";
import {
  fetchMyRoleRequests,
  GrcApiError,
  submitRoleUpgradeRequest,
} from "@/lib/grc-client";
import type { RoleUpgradeRequestRead, SessionInfoResponse, UserRole } from "@/types/grc";

const REQUESTABLE_ROLES: { value: Exclude<UserRole, "USER">; label: string }[] = [
  { value: "CONTROL_OWNER", label: "Control Owner (Manage controls & submit evidence)" },
  { value: "EVIDENCE_REVIEWER", label: "Evidence Reviewer (Review proof & run control tests)" },
  { value: "READ_ONLY_AUDITOR", label: "Read-Only Auditor (Audit inspection & reports)" },
  { value: "ADMIN", label: "Admin (Triage, controls & standard user ops — Super-Admin approval)" },
  { value: "SUPER_ADMIN", label: "Super-Admin (Root governance — Super-Admin approval)" },
];

export function RoleUpgradeRequestCard({ session }: { session: SessionInfoResponse }) {
  const availableOptions = REQUESTABLE_ROLES.filter((r) => r.value !== session.user.role);
  const [requests, setRequests] = useState<RoleUpgradeRequestRead[]>([]);
  const [requestedRole, setRequestedRole] = useState<Exclude<UserRole, "USER">>(
    () => availableOptions[0]?.value ?? "CONTROL_OWNER"
  );
  const [justification, setJustification] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadMine = useCallback(async () => {
    try {
      setRequests(await fetchMyRoleRequests());
    } catch {
      // Non-blocking
    }
  }, []);

  useEffect(() => {
    if (session.user.role !== "SUPER_ADMIN") void loadMine();
  }, [session.user.role, loadMine]);

  if (session.user.role === "SUPER_ADMIN") return null;

  const hasPending = requests.some((r) => r.status === "PENDING");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || justification.trim().length < 8) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const created = await submitRoleUpgradeRequest({
        requested_role: requestedRole,
        justification: justification.trim(),
      });
      setJustification("");
      setNotice(
        `Access upgrade request to ${created.requested_role} submitted. Eligible Admins / Super-Admins have been notified.`
      );
      await loadMine();
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Failed to submit access upgrade request.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4 rounded-2xl border border-[#E5E7EB] bg-white/95 p-5 shadow-sm backdrop-blur-md dark:border-white/[0.12] dark:bg-[#0D1017]/85">
      <div className="border-b border-[#E5E7EB] pb-3 dark:border-white/[0.08]">
        <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
          <ShieldPlus className="h-3.5 w-3.5" />
          GRC Role &amp; Workspace Access
        </div>
        <h2 className="mt-1 text-base font-semibold text-slate-900 dark:text-slate-50">
          Request Access Upgrade
        </h2>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Current role: <strong className="font-mono">{session.user.role}</strong>. Standard GRC
          roles are reviewed by Admins or Super-Admins; privileged roles require Super-Admin approval.
        </p>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-rose-500/35 bg-rose-50 p-3 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-start gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs text-emerald-900 dark:text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{notice}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 md:grid-cols-12">
        <label className="space-y-1 text-xs md:col-span-5">
          <span className="font-medium text-slate-700 dark:text-slate-300">Requested Role</span>
          <select
            value={requestedRole}
            disabled={hasPending || busy}
            onChange={(e) => setRequestedRole(e.target.value as Exclude<UserRole, "USER">)}
            className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-100"
          >
            {availableOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1 text-xs md:col-span-5">
          <span className="font-medium text-slate-700 dark:text-slate-300">Justification</span>
          <input
            type="text"
            required
            minLength={8}
            maxLength={600}
            disabled={hasPending || busy}
            value={justification}
            onChange={(e) => setJustification(e.target.value)}
            placeholder="e.g., Assigned as Access Management control owner for Q4 audit"
            className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-100"
          />
        </label>

        <div className="flex items-end md:col-span-2">
          <button
            type="submit"
            disabled={hasPending || busy || justification.trim().length < 8}
            className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-45 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ArrowUpRight className="h-3.5 w-3.5" />}
            Request
          </button>
        </div>
      </form>

      {requests.length > 0 && (
        <div className="space-y-2 border-t border-[#E5E7EB] pt-3 dark:border-white/[0.08]">
          {requests.map((r) => (
            <div
              key={r.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-xs dark:border-slate-800 dark:bg-obsidian-950/80"
            >
              <div>
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                  {r.current_role} → {r.requested_role}
                </span>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{r.justification}</p>
                {r.decision_note && (
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    Note: {r.decision_note}
                  </p>
                )}
              </div>
              <span
                className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                  r.status === "APPROVED"
                    ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    : r.status === "DECLINED"
                      ? "border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                      : "border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                }`}
              >
                {r.status}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
