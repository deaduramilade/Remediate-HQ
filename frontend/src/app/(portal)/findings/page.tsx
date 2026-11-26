"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  Link2,
  Loader2,
  Lock,
  Plus,
} from "lucide-react";
import { usePortalSession } from "@/components/auth/PortalSessionProvider";
import { SlideOverDrawer } from "@/components/ui/SlideOverDrawer";
import { StatusPill } from "@/components/ui/StatusPill";
import {
  createFindingRecord,
  fetchControls,
  fetchFindings,
  GrcApiError,
  reopenFindingRecord,
  downloadRemediationAttachment,
  submitFindingRemediation,
  submitRemediationFile,
  verifyFindingClosure,
} from "@/lib/grc-client";
import type { ControlDetail, FindingRead, FindingSeverity } from "@/types/grc";

export default function FindingsPage() {
  const { session } = usePortalSession();
  const [findings, setFindings] = useState<FindingRead[]>([]);
  const [controls, setControls] = useState<ControlDetail[]>([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [selected, setSelected] = useState<FindingRead | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Remediation / Verification / Reopen form state
  const [remNotes, setRemNotes] = useState("");
  const [remLink, setRemLink] = useState("");
  const [remFile, setRemFile] = useState<File | null>(null);
  const [remFileKey, setRemFileKey] = useState(0);
  const [verifySummary, setVerifySummary] = useState("");
  const [reopenReason, setReopenReason] = useState("");

  // Create finding state
  const [newControlId, setNewControlId] = useState("CTL-09");
  const [newTitle, setNewTitle] = useState("");
  const [newSeverity, setNewSeverity] = useState<FindingSeverity>("High");
  const [newCap, setNewCap] = useState("");
  const [newRec, setNewRec] = useState("");
  const [newDue, setNewDue] = useState("2026-12-08");

  const loadData = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setError(null);
    try {
      const [fndList, ctlList] = await Promise.all([
        fetchFindings({ status: statusFilter || undefined }),
        fetchControls(),
      ]);
      setFindings(fndList);
      setControls(ctlList);
      setSelected((prev) =>
        prev ? fndList.find((item) => item.id === prev.id) ?? null : null
      );
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Failed to load findings.");
    } finally {
      setLoading(false);
    }
  }, [session, statusFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleCreateFinding(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const created = await createFindingRecord({
        control_id: newControlId,
        title: newTitle,
        severity: newSeverity,
        corrective_action_plan: newCap,
        recommendations: newRec || undefined,
        due_date: newDue,
      });
      setCreateOpen(false);
      setNewTitle("");
      setNewCap("");
      setNewRec("");
      setFeedback(
        `${created.id} created & auto-assigned to ${created.owner_name}. Admins & Owner notified.`
      );
      await loadData();
      setSelected(created);
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Failed to raise finding.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRemediate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selected) return;
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      if (remFile) {
        await submitRemediationFile(selected.id, {
          file: remFile,
          remediation_notes: remNotes,
          remediation_link: remLink || undefined,
        });
      } else {
        await submitFindingRemediation(selected.id, {
          remediation_notes: remNotes,
          remediation_link: remLink || undefined,
        });
      }
      setRemNotes("");
      setRemLink("");
      setRemFile(null);
      setRemFileKey((k) => k + 1);
      setFeedback(`Remediation proof submitted for ${selected.id}; awaiting independent verification.`);
      await loadData();
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Failed to submit remediation.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerifyClose() {
    if (!selected) return;
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const closed = await verifyFindingClosure(selected.id, {
        verification_summary: verifySummary,
      });
      setVerifySummary("");
      setFeedback(
        `${closed.id} verified Closed. Automated completion email with solution dispatched to original submitter (${closed.raised_by_email}).`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Failed to verify finding closure.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReopen() {
    if (!selected) return;
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const reopened = await reopenFindingRecord(selected.id, {
        reopen_reason: reopenReason,
      });
      setReopenReason("");
      setFeedback(`${reopened.id} reopened with mandatory rationale and owner notified.`);
      await loadData();
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Failed to reopen finding.");
    } finally {
      setSubmitting(false);
    }
  }

  const isOwnerOfSelected = Boolean(
    session && selected && session.user.id === selected.owner_id
  );
  const isAuditor = session?.user.role === "READ_ONLY_AUDITOR";

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-[#E5E7EB] bg-white p-4 sm:flex-row sm:items-center sm:p-6 dark:border-slate-800 dark:bg-obsidian-900">
        <div>
          <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            <AlertTriangle className="h-3.5 w-3.5" />
            Findings &amp; CAPA Tracker ({findings.length} Findings)
          </div>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            Audit Findings, Corrective Actions &amp; Closure Verification
          </h1>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Tracks severity, recommendations, due dates (including overdue &amp; reopened{" "}
            <span className="font-mono">FND-04</span>), SoD-guarded closure, and automated
            submitter solution notification.
          </p>
        </div>

        {!isAuditor && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex w-full shrink-0 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 sm:w-auto dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
          >
            <Plus className="h-3.5 w-3.5" />
            Raise Finding
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 rounded-xl border border-[#E5E7EB] bg-white p-4 dark:border-slate-800 dark:bg-obsidian-900">
        <select
          aria-label="Filter findings by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="w-full rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-1.5 text-xs text-slate-800 sm:w-auto dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-200"
        >
          <option value="">All Statuses</option>
          <option value="Open">Open</option>
          <option value="Remediation Submitted">Remediation Submitted</option>
          <option value="Reopened">Reopened</option>
          <option value="Closed">Closed</option>
        </select>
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

      {/* Findings Table (5 columns on md+, collapsed cleanly on mobile) */}
      <div className="overflow-x-auto rounded-xl border border-[#E5E7EB] bg-white dark:border-slate-800 dark:bg-obsidian-900">
        {loading ? (
          <div className="flex items-center gap-2 p-6 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
            Loading findings...
          </div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E5E7EB] bg-[#FAFAFA] font-mono text-[11px] text-slate-500 dark:border-slate-800 dark:bg-obsidian-950 dark:text-slate-400">
              <tr>
                <th className="px-3 py-3 sm:px-5">Finding</th>
                <th className="px-3 py-3 sm:px-5">Severity</th>
                <th className="hidden px-3 py-3 md:table-cell sm:px-5">Owner</th>
                <th className="hidden px-3 py-3 md:table-cell sm:px-5">Due Date</th>
                <th className="px-3 py-3 sm:px-5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB] dark:divide-slate-800">
              {findings.map((fnd) => (
                <tr
                  key={fnd.id}
                  onClick={() => setSelected(fnd)}
                  className="cursor-pointer transition hover:bg-slate-50 dark:hover:bg-obsidian-850/70"
                >
                  <td className="px-3 py-3 sm:px-5 sm:py-3.5">
                    <div className="font-medium text-slate-900 dark:text-slate-100">
                      <span className="mr-2 font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                        {fnd.id}
                      </span>
                      {fnd.title}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                      {fnd.control_id} ({fnd.nist_csf_code}) · Submitter: {fnd.raised_by_name}
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-slate-500 md:hidden dark:text-slate-400">
                      Owner: {fnd.owner_name} · Due {fnd.due_date}
                    </div>
                  </td>
                  <td className="px-3 py-3 sm:px-5 sm:py-3.5">
                    <StatusPill value={fnd.severity} />
                  </td>
                  <td className="hidden px-3 py-3 text-slate-700 md:table-cell sm:px-5 sm:py-3.5 dark:text-slate-300">
                    {fnd.owner_name}
                  </td>
                  <td className="hidden px-3 py-3 font-mono text-[11px] text-slate-600 md:table-cell sm:px-5 sm:py-3.5 dark:text-slate-400">
                    {fnd.due_date}
                  </td>
                  <td className="px-3 py-3 sm:px-5 sm:py-3.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusPill value={fnd.status} />
                      {fnd.is_overdue && <StatusPill value="Overdue" />}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Finding Detail & CAPA Verification Drawer */}
      <SlideOverDrawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `${selected.id} — ${selected.title}` : ""}
        subtitle={
          selected
            ? `${selected.control_id} (${selected.nist_csf_code}) · Owner: ${selected.owner_name}`
            : ""
        }
        badge={
          selected && (
            <>
              <StatusPill value={selected.severity} />
              <StatusPill value={selected.status} />
              {selected.is_overdue && <StatusPill value="Overdue" />}
            </>
          )
        }
      >
        {selected && (
          <div className="space-y-5 text-xs">
            <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-4 dark:border-slate-800 dark:bg-obsidian-950">
              <p className="font-mono text-[10px] uppercase text-slate-500">
                Corrective Action Plan
              </p>
              <p className="mt-1 leading-relaxed text-slate-800 dark:text-slate-200">
                {selected.corrective_action_plan}
              </p>
              {selected.recommendations && (
                <p className="mt-2 text-slate-600 dark:text-slate-400">
                  <strong>Recommendation:</strong> {selected.recommendations}
                </p>
              )}
              <p className="mt-2 font-mono text-[11px] text-slate-500">
                Original Submitter (notified on completion): {selected.raised_by_name} (
                {selected.raised_by_email})
              </p>
            </div>

            {selected.reopen_reason && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-50/80 p-3.5 text-rose-800 dark:bg-rose-500/10 dark:text-rose-200">
                <p className="font-mono text-[10px] font-semibold uppercase">Reopen Rationale</p>
                <p className="mt-1">{selected.reopen_reason}</p>
              </div>
            )}

            {selected.remediation_notes && (
              <div className="rounded-xl border border-[#E5E7EB] p-3.5 dark:border-slate-800">
                <p className="font-mono text-[10px] uppercase text-slate-500">
                  Submitted Remediation &amp; Solution Notes
                </p>
                <p className="mt-1 text-slate-700 dark:text-slate-300">
                  {selected.remediation_notes}
                </p>
                {selected.remediation_link && (
                  <a
                    href={selected.remediation_link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-flex items-center gap-1 font-mono text-emerald-700 hover:underline dark:text-emerald-400"
                  >
                    <Link2 className="h-3 w-3" />
                    Remediation Proof Link
                  </a>
                )}
                {selected.remediation_storage_key && (
                  <button
                    type="button"
                    onClick={async () => {
                      setError(null);
                      setFeedback(null);
                      try {
                        const saved = await downloadRemediationAttachment(
                          selected.id,
                          selected.remediation_storage_key?.split("/").pop() ?? `${selected.id}_proof`
                        );
                        setFeedback(`Downloaded ${saved.filename} (access recorded in audit log).`);
                      } catch (err) {
                        setError(
                          err instanceof GrcApiError ? err.message : "Attachment download failed."
                        );
                      }
                    }}
                    className="mt-2 ml-3 inline-flex items-center gap-1 font-mono text-emerald-700 hover:underline dark:text-emerald-400"
                  >
                    <Download className="h-3 w-3" />
                    Download Remediation Attachment
                  </button>
                )}
              </div>
            )}

            {/* Owner Remediation Submission */}
            {!isAuditor && selected.status !== "Closed" && (
              <form
                onSubmit={handleRemediate}
                className="space-y-3 rounded-xl border border-[#E5E7EB] p-4 dark:border-slate-800"
              >
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                  Submit CAPA Remediation Proof
                </h3>
                <textarea
                  required
                  minLength={10}
                  rows={2}
                  value={remNotes}
                  onChange={(e) => setRemNotes(e.target.value)}
                  placeholder="Describe implemented remediation and supporting controls..."
                  className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
                />
                <input
                  key={remFileKey}
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.csv,.txt,.log,.json,.docx,.xlsx"
                  onChange={(e) => setRemFile(e.target.files?.[0] ?? null)}
                  className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 font-mono dark:border-slate-700 dark:bg-obsidian-950"
                />
                <input
                  type="url"
                  value={remLink}
                  onChange={(e) => setRemLink(e.target.value)}
                  placeholder="https://vault.paybridge.ng/capa/..."
                  className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 font-mono dark:border-slate-700 dark:bg-obsidian-950"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-lg bg-slate-900 py-2 font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-500 dark:text-obsidian-950"
                >
                  Submit Remediation for Verification
                </button>
              </form>
            )}

            {/* Independent Verification & Reopen (SoD Guarded) */}
            {!isAuditor && (
              <div className="space-y-3 rounded-xl border border-[#E5E7EB] p-4 dark:border-slate-800">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                  Independent CAPA Verification &amp; Reopen
                </h3>

                {isOwnerOfSelected ? (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-50 p-3 text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
                    <Lock className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      <strong>Segregation of Duties Guard:</strong> Finding owners cannot verify or
                      close their own corrective actions (HTTP 403).
                    </span>
                  </div>
                ) : (
                  <>
                    <div className="space-y-2">
                      <textarea
                        rows={2}
                        value={verifySummary}
                        onChange={(e) => setVerifySummary(e.target.value)}
                        placeholder="Verified solution summary (emailed automatically to original submitter on closure)..."
                        className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
                      />
                      <button
                        type="button"
                        disabled={submitting || verifySummary.trim().length < 10}
                        onClick={() => void handleVerifyClose()}
                        className="w-full rounded-lg bg-emerald-600 py-2 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                      >
                        Verify Complete &amp; Email Submitter Solution
                      </button>
                    </div>

                    <div className="space-y-2 border-t border-[#E5E7EB] pt-3 dark:border-slate-800">
                      <textarea
                        rows={2}
                        value={reopenReason}
                        onChange={(e) => setReopenReason(e.target.value)}
                        placeholder="Mandatory reason to reopen finding due to inadequate remediation..."
                        className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
                      />
                      <button
                        type="button"
                        disabled={submitting || reopenReason.trim().length < 5}
                        onClick={() => void handleReopen()}
                        className="w-full rounded-lg bg-rose-600 py-2 font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
                      >
                        Reopen Finding
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </SlideOverDrawer>

      {/* Create Finding Drawer */}
      <SlideOverDrawer
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Raise New Audit Finding (CAPA)"
        subtitle="Auto-assigns to matching domain owner and alerts Admins + Owner."
      >
        <form onSubmit={handleCreateFinding} className="space-y-3.5 text-xs">
          <label className="block space-y-1">
            <span className="font-medium">Linked Control</span>
            <select
              value={newControlId}
              onChange={(e) => setNewControlId(e.target.value)}
              className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
            >
              {controls.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.id} — {c.title}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="font-medium">Finding Title</span>
            <input
              required
              minLength={5}
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="font-medium">Severity</span>
              <select
                value={newSeverity}
                onChange={(e) => setNewSeverity(e.target.value as FindingSeverity)}
                className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
              >
                <option value="Critical">Critical</option>
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="font-medium">CAPA Due Date</span>
              <input
                required
                type="date"
                value={newDue}
                onChange={(e) => setNewDue(e.target.value)}
                className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="font-medium">Corrective Action Plan</span>
            <textarea
              required
              minLength={10}
              rows={2}
              value={newCap}
              onChange={(e) => setNewCap(e.target.value)}
              className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-medium">Recommendations (optional)</span>
            <textarea
              rows={2}
              value={newRec}
              onChange={(e) => setNewRec(e.target.value)}
              className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
            />
          </label>
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-slate-900 py-2.5 font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-500 dark:text-obsidian-950"
          >
            {submitting ? "Raising Finding..." : "Raise Finding & Notify"}
          </button>
        </form>
      </SlideOverDrawer>
    </div>
  );
}

