"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Loader2,
  Plus,
  Shield,
} from "lucide-react";
import { usePortalSession } from "@/components/auth/PortalSessionProvider";
import { SlideOverDrawer } from "@/components/ui/SlideOverDrawer";
import { StatusPill } from "@/components/ui/StatusPill";
import {
  createControlRecord,
  fetchControls,
  fetchDirectoryUsers,
  GrcApiError,
} from "@/lib/grc-client";
import type { ControlDetail, ControlDomain, UserSummary } from "@/types/grc";

const DOMAINS: ControlDomain[] = [
  "Access Management",
  "Asset Management",
  "Backups",
  "Incident Handling",
  "Governance",
];

export default function ControlsPage() {
  const { session } = usePortalSession();
  const [controls, setControls] = useState<ControlDetail[]>([]);
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [domainFilter, setDomainFilter] = useState("");
  const [effFilter, setEffFilter] = useState("");
  const [selected, setSelected] = useState<ControlDetail | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create form state
  const [newTitle, setNewTitle] = useState("");
  const [newDomain, setNewDomain] = useState<ControlDomain>("Access Management");
  const [newObjective, setNewObjective] = useState("");
  const [newOwnerId, setNewOwnerId] = useState("");
  const [newFrequency, setNewFrequency] = useState("Quarterly");
  const [newRegRef, setNewRegRef] = useState("CBN Cybersecurity Guidelines");
  const [newNistCode, setNewNistCode] = useState("PR.AA-01");
  const [newNistReason, setNewNistReason] = useState("");
  const [saving, setSaving] = useState(false);

  const canCreate = Boolean(
    session &&
      ["ADMIN", "SUPER_ADMIN", "EVIDENCE_REVIEWER"].includes(session.user.role)
  );

  const loadData = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setError(null);
    try {
      const [ctlList, userList] = await Promise.all([
        fetchControls({
          domain: domainFilter || undefined,
          effectiveness_status: effFilter || undefined,
        }),
        fetchDirectoryUsers(),
      ]);
      setControls(ctlList);
      setUsers(userList);
      if (!newOwnerId && userList.length > 0) {
        const firstOwner = userList.find((u) => u.role === "CONTROL_OWNER") ?? userList[0];
        setNewOwnerId(firstOwner.id);
      }
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Failed to load controls.");
    } finally {
      setLoading(false);
    }
  }, [session, domainFilter, effFilter, newOwnerId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleCreateControl(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await createControlRecord({
        title: newTitle,
        domain: newDomain,
        objective: newObjective,
        owner_id: newOwnerId,
        review_frequency: newFrequency,
        regulatory_reference: newRegRef,
        nist_csf_code: newNistCode,
        nist_mapping_explanation: newNistReason,
      });
      setCreateOpen(false);
      setNewTitle("");
      setNewObjective("");
      setNewNistReason("");
      await loadData();
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Unable to create control.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-[#E5E7EB] bg-white p-4 sm:flex-row sm:items-center sm:p-6 dark:border-slate-800 dark:bg-obsidian-900">
        <div>
          <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            <Shield className="h-3.5 w-3.5" />
            NIST CSF 2.0 Controls Registry ({controls.length} Controls)
          </div>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            PayBridge NG Security Controls Library
          </h1>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Evidence completeness is tracked independently from Control Effectiveness (`CTL-02`
            remains <span className="font-mono">Not Assessed</span> even with accepted evidence).
          </p>
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex w-full shrink-0 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 sm:w-auto dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
          >
            <Plus className="h-3.5 w-3.5" />
            New Control
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="grid w-full gap-2.5 rounded-xl border border-[#E5E7EB] bg-white p-4 sm:flex sm:flex-wrap sm:items-center sm:gap-3 dark:border-slate-800 dark:bg-obsidian-900">
        <select
          aria-label="Filter by Domain"
          value={domainFilter}
          onChange={(e) => setDomainFilter(e.target.value)}
          className="w-full rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-1.5 text-xs text-slate-800 sm:w-auto dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-200"
        >
          <option value="">All Domains</option>
          {DOMAINS.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by Effectiveness"
          value={effFilter}
          onChange={(e) => setEffFilter(e.target.value)}
          className="w-full rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-1.5 text-xs text-slate-800 sm:w-auto dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-200"
        >
          <option value="">All Effectiveness States</option>
          <option value="Effective">Effective</option>
          <option value="Ineffective">Ineffective</option>
          <option value="Not Assessed">Not Assessed</option>
        </select>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-50 p-3 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Calm Table (5 columns on md+, collapsed cleanly on mobile) */}
      <div className="overflow-x-auto rounded-xl border border-[#E5E7EB] bg-white dark:border-slate-800 dark:bg-obsidian-900">
        {loading ? (
          <div className="flex items-center gap-2 p-6 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
            Loading controls...
          </div>
        ) : (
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
              {controls.map((ctl) => (
                <tr
                  key={ctl.id}
                  onClick={() => setSelected(ctl)}
                  className="cursor-pointer transition hover:bg-slate-50 dark:hover:bg-obsidian-850/70"
                >
                  <td className="px-3 py-3 sm:px-5 sm:py-3.5">
                    <div className="font-medium text-slate-900 dark:text-slate-100">
                      <span className="mr-2 font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                        {ctl.id}
                      </span>
                      {ctl.title}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {ctl.domain} · {ctl.review_frequency}
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-slate-500 md:hidden dark:text-slate-400">
                      {ctl.nist_csf_code} · {ctl.owner_name}
                    </div>
                  </td>
                  <td className="hidden px-3 py-3 font-mono text-slate-700 md:table-cell sm:px-5 sm:py-3.5 dark:text-slate-300">
                    {ctl.nist_csf_code}
                  </td>
                  <td className="hidden px-3 py-3 text-slate-700 md:table-cell sm:px-5 sm:py-3.5 dark:text-slate-300">
                    {ctl.owner_name}
                  </td>
                  <td className="px-3 py-3 sm:px-5 sm:py-3.5">
                    <StatusPill value={ctl.evidence_status} />
                  </td>
                  <td className="px-3 py-3 sm:px-5 sm:py-3.5">
                    <StatusPill value={ctl.effectiveness_status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Control Detail Drawer */}
      <SlideOverDrawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `${selected.id} — ${selected.title}` : ""}
        subtitle={selected ? `${selected.domain} · ${selected.review_frequency} Review` : ""}
        badge={
          selected && (
            <>
              <StatusPill value={selected.evidence_status} />
              <StatusPill value={selected.effectiveness_status} />
            </>
          )
        }
      >
        {selected && (
          <div className="space-y-5 text-xs">
            <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-4 dark:border-slate-800 dark:bg-obsidian-950">
              <p className="font-mono text-[11px] font-semibold uppercase text-slate-500">
                Control Objective
              </p>
              <p className="mt-1.5 leading-relaxed text-slate-700 dark:text-slate-200">
                {selected.objective}
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-[#E5E7EB] p-3.5 dark:border-slate-800">
                <p className="font-mono text-[10px] uppercase text-slate-500">Responsible Owner</p>
                <p className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                  {selected.owner_name}
                </p>
                <p className="font-mono text-[11px] text-slate-500">{selected.owner_email}</p>
              </div>
              <div className="rounded-xl border border-[#E5E7EB] p-3.5 dark:border-slate-800">
                <p className="font-mono text-[10px] uppercase text-slate-500">
                  Regulatory &amp; NIST Reference
                </p>
                <p className="mt-1 font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                  {selected.nist_csf_code}
                </p>
                <p className="text-[11px] text-slate-500">{selected.regulatory_reference}</p>
              </div>
            </div>

            <div className="rounded-xl border border-[#E5E7EB] p-4 dark:border-slate-800">
              <p className="font-mono text-[11px] font-semibold uppercase text-slate-500">
                NIST CSF 2.0 Mapping Rationale
              </p>
              <p className="mt-1.5 leading-relaxed text-slate-700 dark:text-slate-300">
                {selected.nist_mapping_explanation}
              </p>
            </div>

            <div className="flex flex-wrap gap-2.5 pt-2">
              <Link
                href="/evidence"
                className="rounded-lg border border-[#E5E7EB] bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-obsidian-850 dark:text-slate-200"
              >
                Inspect Evidence Vault
              </Link>
              <Link
                href="/testing"
                className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-500 dark:text-obsidian-950"
              >
                Execute Independent Test
              </Link>
            </div>
          </div>
        )}
      </SlideOverDrawer>

      {/* New Control Drawer */}
      <SlideOverDrawer
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Register New Security Control"
        subtitle="Mapped to NIST CSF 2.0 with decoupled initial Not Assessed effectiveness."
      >
        <form onSubmit={handleCreateControl} className="space-y-3.5 text-xs">
          <label className="block space-y-1">
            <span className="font-medium text-slate-700 dark:text-slate-300">Control Title</span>
            <input
              required
              minLength={5}
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="e.g. Enforce Biometric Step-Up on High-Value Transfers"
              className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="font-medium text-slate-700 dark:text-slate-300">Domain</span>
              <select
                value={newDomain}
                onChange={(e) => setNewDomain(e.target.value as ControlDomain)}
                className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
              >
                {DOMAINS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="font-medium text-slate-700 dark:text-slate-300">Owner</span>
              <select
                value={newOwnerId}
                onChange={(e) => setNewOwnerId(e.target.value)}
                className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
              >
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.full_name} ({u.role})
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="font-medium text-slate-700 dark:text-slate-300">NIST CSF 2.0 Code</span>
              <input
                required
                value={newNistCode}
                onChange={(e) => setNewNistCode(e.target.value)}
                className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 font-mono dark:border-slate-700 dark:bg-obsidian-950"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-medium text-slate-700 dark:text-slate-300">Review Frequency</span>
              <input
                required
                value={newFrequency}
                onChange={(e) => setNewFrequency(e.target.value)}
                className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Regulatory Reference
            </span>
            <input
              required
              value={newRegRef}
              onChange={(e) => setNewRegRef(e.target.value)}
              className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-medium text-slate-700 dark:text-slate-300">Control Objective</span>
            <textarea
              required
              minLength={10}
              rows={2}
              value={newObjective}
              onChange={(e) => setNewObjective(e.target.value)}
              className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              NIST Mapping Explanation
            </span>
            <textarea
              required
              minLength={10}
              rows={2}
              value={newNistReason}
              onChange={(e) => setNewNistReason(e.target.value)}
              className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
            />
          </label>

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-lg bg-slate-900 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-500 dark:text-obsidian-950"
          >
            {saving ? "Registering..." : "Create Control"}
          </button>
        </form>
      </SlideOverDrawer>
    </div>
  );
}

