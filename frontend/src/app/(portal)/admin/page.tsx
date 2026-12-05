"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Edit3,
  Loader2,
  Lock,
  Settings2,
  UserPlus,
} from "lucide-react";
import { usePortalSession } from "@/components/auth/PortalSessionProvider";
import { AdminCommandRoom } from "@/components/admin/AdminCommandRoom";
import { DsarQueueCard } from "@/components/admin/DsarQueueCard";
import { RoleUpgradeQueueCard } from "@/components/admin/RoleUpgradeQueueCard";
import { AdminWorkCalendar } from "@/components/calendar/AdminWorkCalendar";
import { AdminAttendanceLogCard } from "@/components/presence/AdminAttendanceLogCard";
import { useTheme } from "@/components/theme/ThemeProvider";
import { PresenceCards } from "@/components/ui/presence-cards";
import { SlideOverDrawer } from "@/components/ui/SlideOverDrawer";
import { StatusPill } from "@/components/ui/StatusPill";
import {
  fetchControls,
  fetchDirectoryUsers,
  fetchEvidenceItems,
  GrcApiError,
  inviteStandardUser,
  overrideEvidenceOwner,
  updateControlRecord,
} from "@/lib/grc-client";
import type {
  ControlDetail,
  ControlDomain,
  EvidenceItemRead,
  UserSummary,
} from "@/types/grc";

const DOMAINS: ControlDomain[] = [
  "Access Management",
  "Asset Management",
  "Backups",
  "Incident Handling",
  "Governance",
];

export default function AdminPage() {
  const { session, adminPresence, refreshAdminPresence } = usePortalSession();
  const { theme } = useTheme();
  const [controls, setControls] = useState<ControlDetail[]>([]);
  const [evidence, setEvidence] = useState<EvidenceItemRead[]>([]);
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Override state
  const [overrideTarget, setOverrideTarget] = useState<Record<string, string>>({});
  const [overrideReason, setOverrideReason] = useState<Record<string, string>>({});

  // Invite Standard User state
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [inviteRole, setInviteRole] = useState<
    "CONTROL_OWNER" | "EVIDENCE_REVIEWER" | "READ_ONLY_AUDITOR"
  >("CONTROL_OWNER");
  const [inviteSpecialty, setInviteSpecialty] = useState("Access Management");

  // Edit Control drawer state
  const [editingControl, setEditingControl] = useState<ControlDetail | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDomain, setEditDomain] = useState<ControlDomain>("Access Management");
  const [editOwnerId, setEditOwnerId] = useState("");
  const [editFreq, setEditFreq] = useState("");
  const [editRegRef, setEditRegRef] = useState("");
  const [editNistCode, setEditNistCode] = useState("");
  const [editObjective, setEditObjective] = useState("");
  const [editNistReason, setEditNistReason] = useState("");

  const isPrivileged = Boolean(
    session && (session.user.role === "ADMIN" || session.user.role === "SUPER_ADMIN")
  );

  const loadData = useCallback(async () => {
    if (!session || !isPrivileged) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [ctlList, evList, userList] = await Promise.all([
        fetchControls(),
        fetchEvidenceItems(),
        fetchDirectoryUsers(),
      ]);
      setControls(ctlList);
      setEvidence(evList);
      setUsers(userList);
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Failed to load Admin console.");
    } finally {
      setLoading(false);
    }
  }, [session, isPrivileged]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  if (session && !isPrivileged) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-50 p-6 text-xs text-rose-800 dark:bg-rose-500/10 dark:text-rose-200">
        <div className="flex items-center gap-2 font-semibold">
          <Lock className="h-4 w-4" />
          403 Forbidden · ADMIN or SUPER_ADMIN Privileges Required
        </div>
        <p className="mt-2">
          Your active role (<span className="font-mono">{session.user.role}</span>) cannot access
          Admin triage or user management controls.
        </p>
      </div>
    );
  }

  async function handleOverride(ev: EvidenceItemRead) {
    const newOwnerId = overrideTarget[ev.id] || ev.owner_id;
    const reason = (overrideReason[ev.id] || "").trim();
    if (reason.length < 5) {
      setError("Provide at least 5 characters explaining the owner override.");
      return;
    }
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const updated = await overrideEvidenceOwner(ev.id, {
        new_owner_id: newOwnerId,
        reason,
      });
      setOverrideReason((prev) => ({ ...prev, [ev.id]: "" }));
      setFeedback(`Reassigned ${updated.id} to ${updated.owner_name} and notified owner.`);
      await loadData();
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Override failed.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleInviteUser(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const user = await inviteStandardUser({
        email: inviteEmail,
        full_name: inviteName,
        role: inviteRole,
        domain_specialty: inviteSpecialty || undefined,
      });
      setInviteEmail("");
      setInviteName("");
      setFeedback(`Provisioned/updated ${user.email} as ${user.role}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Failed to assign standard user.");
    } finally {
      setSubmitting(false);
    }
  }

  function openEditControl(ctl: ControlDetail) {
    setEditingControl(ctl);
    setEditTitle(ctl.title);
    setEditDomain(ctl.domain);
    setEditOwnerId(ctl.owner_id);
    setEditFreq(ctl.review_frequency);
    setEditRegRef(ctl.regulatory_reference);
    setEditNistCode(ctl.nist_csf_code);
    setEditObjective(ctl.objective);
    setEditNistReason(ctl.nist_mapping_explanation);
  }

  async function handleSaveControl(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingControl) return;
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const updated = await updateControlRecord(editingControl.id, {
        title: editTitle,
        domain: editDomain,
        objective: editObjective,
        owner_id: editOwnerId,
        review_frequency: editFreq,
        regulatory_reference: editRegRef,
        nist_csf_code: editNistCode,
        nist_mapping_explanation: editNistReason,
      });
      setEditingControl(null);
      setFeedback(`Updated control metadata for ${updated.id} (${updated.nist_csf_code}).`);
      await loadData();
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Control update failed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-[#E5E7EB] bg-white p-4 sm:flex-row sm:items-center sm:p-6 dark:border-slate-800 dark:bg-obsidian-900">
        <div>
          <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300">
            <Settings2 className="h-3.5 w-3.5" />
            Admin Console · 30m Lock / 12h Cap
          </div>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            Triage, Controls &amp; Users
          </h1>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Admins stay bound by SoD (403). Role elevation requires{" "}
            <span className="font-medium">Super-Admin Governance</span>.
          </p>
        </div>
      </div>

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

      {loading ? (
        <div className="flex items-center gap-2 rounded-xl border border-[#E5E7EB] bg-white p-6 text-xs text-slate-500 dark:border-slate-800 dark:bg-obsidian-900">
          <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
          Loading Admin console...
        </div>
      ) : (
        <div className="space-y-6">
          <PresenceCards
            theme={theme}
            presence={adminPresence}
            loading={loading}
            onRefresh={() => void refreshAdminPresence()}
          />

          <div className="grid gap-6 xl:grid-cols-12">
          {/* Standard User Assignment */}
          <section className="rounded-xl border border-[#E5E7EB] bg-white p-4 sm:p-5 xl:col-span-4 dark:border-slate-800 dark:bg-obsidian-900">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <UserPlus className="h-4 w-4 text-emerald-500" />
              Invite / Assign Standard User
            </h2>
            <form onSubmit={handleInviteUser} className="mt-4 space-y-3 text-xs">
              <input
                required
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="new.owner@paybridge.ng"
                className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
              />
              <input
                required
                minLength={2}
                value={inviteName}
                onChange={(e) => setInviteName(e.target.value)}
                placeholder="Full Name"
                className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
              />
              <select
                value={inviteRole}
                onChange={(e) =>
                  setInviteRole(
                    e.target.value as "CONTROL_OWNER" | "EVIDENCE_REVIEWER" | "READ_ONLY_AUDITOR"
                  )
                }
                className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
              >
                <option value="CONTROL_OWNER">CONTROL_OWNER (20m · 24h)</option>
                <option value="EVIDENCE_REVIEWER">EVIDENCE_REVIEWER (20m · 24h)</option>
                <option value="READ_ONLY_AUDITOR">READ_ONLY_AUDITOR (20m · 24h)</option>
              </select>
              <select
                value={inviteSpecialty}
                onChange={(e) => setInviteSpecialty(e.target.value)}
                className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
              >
                {DOMAINS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
                <option value="Compliance & Testing">Compliance &amp; Testing</option>
                <option value="Internal Audit">Internal Audit</option>
              </select>
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-lg bg-slate-900 py-2 font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-500 dark:text-obsidian-950"
              >
                Save Standard User Role
              </button>
            </form>
          </section>

          {/* Auto-Assigned Evidence Triage & Owner Override */}
          <section className="rounded-xl border border-[#E5E7EB] bg-white p-4 sm:p-5 xl:col-span-8 dark:border-slate-800 dark:bg-obsidian-900">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Evidence Triage &amp; Owner Assignment Override
            </h2>
            <div className="mt-3 space-y-3">
              {evidence
                .filter((e) => e.status !== "Accepted")
                .slice(0, 6)
                .map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-3.5 text-xs dark:border-slate-800 dark:bg-obsidian-950"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                          {ev.id}
                        </span>{" "}
                        <span className="font-medium text-slate-900 dark:text-slate-100">
                          {ev.title}
                        </span>
                      </div>
                      <StatusPill value={ev.status} />
                    </div>
                    <div className="mt-2.5 grid gap-2 sm:grid-cols-12">
                      <select
                        value={overrideTarget[ev.id] || ev.owner_id}
                        onChange={(e) =>
                          setOverrideTarget((prev) => ({ ...prev, [ev.id]: e.target.value }))
                        }
                        className="min-w-0 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 sm:col-span-4 dark:border-slate-700 dark:bg-obsidian-900"
                      >
                        {users.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.full_name} ({u.role})
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={overrideReason[ev.id] || ""}
                        onChange={(e) =>
                          setOverrideReason((prev) => ({ ...prev, [ev.id]: e.target.value }))
                        }
                        placeholder="Override reason for audit log..."
                        className="min-w-0 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 sm:col-span-5 dark:border-slate-700 dark:bg-obsidian-900"
                      />
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleOverride(ev)}
                        className="rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 font-semibold hover:bg-slate-50 sm:col-span-3 dark:border-slate-700 dark:bg-obsidian-850"
                      >
                        Reassign
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          </section>

          {/* Controls Catalogue CRUD Table */}
          <section className="overflow-x-auto rounded-xl border border-[#E5E7EB] bg-white xl:col-span-12 dark:border-slate-800 dark:bg-obsidian-900">
            <div className="border-b border-[#E5E7EB] px-4 py-3.5 sm:px-5 sm:py-4 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Controls Catalogue Editor ({controls.length} Controls)
              </h2>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E5E7EB] bg-[#FAFAFA] font-mono text-[11px] text-slate-500 dark:border-slate-800 dark:bg-obsidian-950">
                <tr>
                  <th className="px-3 py-3 sm:px-5">Control</th>
                  <th className="hidden px-3 py-3 md:table-cell sm:px-5">NIST CSF 2.0</th>
                  <th className="hidden px-3 py-3 md:table-cell sm:px-5">Owner</th>
                  <th className="px-3 py-3 sm:px-5">Effectiveness</th>
                  <th className="px-3 py-3 sm:px-5">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB] dark:divide-slate-800">
                {controls.map((ctl) => (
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
                      <StatusPill value={ctl.effectiveness_status} />
                    </td>
                    <td className="px-3 py-3 sm:px-5">
                      <button
                        type="button"
                        onClick={() => openEditControl(ctl)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E5E7EB] px-2.5 py-1 font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-obsidian-800"
                      >
                        <Edit3 className="h-3 w-3" />
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>

        <RoleUpgradeQueueCard />

        <DsarQueueCard />

        <AdminCommandRoom />

        <AdminWorkCalendar />
        <AdminAttendanceLogCard />
        </div>
      )}

      {/* Edit Control Drawer */}
      <SlideOverDrawer
        open={Boolean(editingControl)}
        onClose={() => setEditingControl(null)}
        title={editingControl ? `Edit Control ${editingControl.id}` : ""}
        subtitle="Control Effectiveness status cannot be altered via metadata edits."
      >
        <form onSubmit={handleSaveControl} className="space-y-3 text-xs">
          <label className="block space-y-1">
            <span className="font-medium">Title</span>
            <input
              required
              minLength={5}
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="font-medium">Domain</span>
              <select
                value={editDomain}
                onChange={(e) => setEditDomain(e.target.value as ControlDomain)}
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
              <span className="font-medium">Owner</span>
              <select
                value={editOwnerId}
                onChange={(e) => setEditOwnerId(e.target.value)}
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
              <span className="font-medium">NIST CSF 2.0 Code</span>
              <input
                required
                value={editNistCode}
                onChange={(e) => setEditNistCode(e.target.value)}
                className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 font-mono dark:border-slate-700 dark:bg-obsidian-950"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-medium">Review Frequency</span>
              <input
                required
                value={editFreq}
                onChange={(e) => setEditFreq(e.target.value)}
                className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="font-medium">Regulatory Reference</span>
            <input
              required
              value={editRegRef}
              onChange={(e) => setEditRegRef(e.target.value)}
              className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-medium">Objective</span>
            <textarea
              required
              rows={2}
              value={editObjective}
              onChange={(e) => setEditObjective(e.target.value)}
              className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-medium">NIST Mapping Rationale</span>
            <textarea
              required
              rows={2}
              value={editNistReason}
              onChange={(e) => setEditNistReason(e.target.value)}
              className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
            />
          </label>
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-slate-900 py-2.5 font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-500 dark:text-obsidian-950"
          >
            Save Control Metadata
          </button>
        </form>
      </SlideOverDrawer>
    </div>
  );
}
