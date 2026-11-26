"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileCheck2,
  GitBranch,
  Link2,
  Loader2,
  Lock,
  Plus,
} from "lucide-react";
import { usePortalSession } from "@/components/auth/PortalSessionProvider";
import { SlideOverDrawer } from "@/components/ui/SlideOverDrawer";
import { StatusPill } from "@/components/ui/StatusPill";
import {
  fetchControls,
  fetchDirectoryUsers,
  fetchEvidenceItems,
  GrcApiError,
  overrideEvidenceOwner,
  downloadProtectedAttachment,
  readFileAsBase64,
  submitEvidenceReview,
  submitEvidenceFile,
  submitEvidenceVersion,
  submitMultimodalIntake,
} from "@/lib/grc-client";
import type {
  ControlDetail,
  EvidenceItemRead,
  SubmissionType,
  UserSummary,
} from "@/types/grc";

export default function EvidencePage() {
  const { session } = usePortalSession();
  const [items, setItems] = useState<EvidenceItemRead[]>([]);
  const [controls, setControls] = useState<ControlDetail[]>([]);
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [periodFilter, setPeriodFilter] = useState("");
  const [selected, setSelected] = useState<EvidenceItemRead | null>(null);
  const [intakeOpen, setIntakeOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Replacement version state
  const [subType, setSubType] = useState<SubmissionType>("MULTI");
  const [entryNotes, setEntryNotes] = useState("");
  const [externalLink, setExternalLink] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [reviewComment, setReviewComment] = useState("");
  const [overrideOwnerId, setOverrideOwnerId] = useState("");
  const [overrideReason, setOverrideReason] = useState("");

  // Intake form state
  const [intakeControlId, setIntakeControlId] = useState("CTL-01");
  const [intakeTitle, setIntakeTitle] = useState("");
  const [intakeDesc, setIntakeDesc] = useState("");
  const [intakePeriod, setIntakePeriod] = useState("Q4 2026");
  const [intakeDueDate, setIntakeDueDate] = useState("2026-12-05");
  const [intakeNotes, setIntakeNotes] = useState("");
  const [intakeLink, setIntakeLink] = useState("");
  const [intakeFile, setIntakeFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setError(null);
    try {
      const [evList, ctlList, userList] = await Promise.all([
        fetchEvidenceItems({
          status: statusFilter || undefined,
          assessment_period: periodFilter || undefined,
        }),
        fetchControls(),
        fetchDirectoryUsers(),
      ]);
      setItems(evList);
      setControls(ctlList);
      setUsers(userList);
      setSelected((prev) =>
        prev ? evList.find((item) => item.id === prev.id) ?? null : null
      );
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Failed to load evidence items.");
    } finally {
      setLoading(false);
    }
  }, [session, statusFilter, periodFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleIntakeSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const intakeBase64 = intakeFile ? await readFileAsBase64(intakeFile) : undefined;
      const created = await submitMultimodalIntake({
        control_id: intakeControlId,
        title: intakeTitle,
        description: intakeDesc,
        assessment_period: intakePeriod,
        due_date: intakeDueDate,
        submission_type: "MULTI",
        entry_notes: intakeNotes || undefined,
        external_link: intakeLink || undefined,
        original_filename: intakeFile?.name,
        attachment_content_base64: intakeBase64,
        attachment_mime_type: intakeFile?.type || undefined,
      });
      setIntakeOpen(false);
      setIntakeTitle("");
      setIntakeDesc("");
      setIntakeNotes("");
      setIntakeLink("");
      setIntakeFile(null);
      setFeedback(
        `${created.id} created & auto-assigned to ${created.owner_name}. Admins & Owner notified.`
      );
      await loadData();
      setSelected(created);
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Intake submission failed.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUploadVersion(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selected) return;
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const updated = file
        ? await submitEvidenceFile(selected.id, {
            file,
            submission_type: subType,
            entry_notes: entryNotes || undefined,
            external_link: externalLink || undefined,
          })
        : await submitEvidenceVersion(selected.id, {
            submission_type: subType,
            entry_notes: entryNotes || undefined,
            external_link: externalLink || undefined,
          });
      setEntryNotes("");
      setExternalLink("");
      setFile(null);
      setFileInputKey((k) => k + 1);
      setFeedback(
        `Appended v${updated.current_version} for ${updated.id}. Prior versions & comments retained.`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Unable to upload version.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReviewDecision(decision: "Under Review" | "Accepted" | "Rejected") {
    if (!selected) return;
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const updated = await submitEvidenceReview(selected.id, {
        status: decision,
        reviewer_comment: reviewComment || undefined,
      });
      setReviewComment("");
      setFeedback(
        decision === "Accepted"
          ? `${updated.id} accepted. Note: Control ${updated.control_id} Effectiveness remains decoupled until tested on /testing.`
          : `${updated.id} marked ${decision}.`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Unable to submit review decision.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleOwnerOverride(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selected || !overrideOwnerId) return;
    setSubmitting(true);
    setError(null);
    try {
      const updated = await overrideEvidenceOwner(selected.id, {
        new_owner_id: overrideOwnerId,
        reason: overrideReason,
      });
      setOverrideReason("");
      setFeedback(`Admin override: ${updated.id} reassigned to ${updated.owner_name}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Owner override failed.");
    } finally {
      setSubmitting(false);
    }
  }

  const isOwnerOfSelected = Boolean(
    session && selected && session.user.id === selected.owner_id
  );
  const isAuditor = session?.user.role === "READ_ONLY_AUDITOR";
  const isAdmin = Boolean(
    session && (session.user.role === "ADMIN" || session.user.role === "SUPER_ADMIN")
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-[#E5E7EB] bg-white p-4 sm:flex-row sm:items-center sm:p-6 dark:border-slate-800 dark:bg-obsidian-900">
        <div>
          <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            <FileCheck2 className="h-3.5 w-3.5" />
            Multi-Modal Evidence Vault ({items.length} Entries)
          </div>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            Evidence Requests, Immutable Versions &amp; Reviews
          </h1>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Supports structured entries, protected attachments, and validated{" "}
            <span className="font-mono">https://</span> links. Rejections require written reasons
            and retain all prior versions (<span className="font-mono">EV-019 v1/v2</span>,{" "}
            <span className="font-mono">EV-014 Expired</span>).
          </p>
        </div>

        {!isAuditor && (
          <button
            type="button"
            onClick={() => setIntakeOpen(true)}
            className="inline-flex w-full shrink-0 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 sm:w-auto dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
          >
            <Plus className="h-3.5 w-3.5" />
            New Intake / Request
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-[#E5E7EB] bg-white p-4 sm:flex sm:flex-wrap sm:gap-3 dark:border-slate-800 dark:bg-obsidian-900">
        <select
          aria-label="Filter by Status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="w-full rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-1.5 text-xs text-slate-800 sm:w-auto dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-200"
        >
          <option value="">All Statuses</option>
          <option value="Requested">Requested</option>
          <option value="Submitted">Submitted</option>
          <option value="Under Review">Under Review</option>
          <option value="Accepted">Accepted</option>
          <option value="Rejected">Rejected</option>
          <option value="Expired">Expired</option>
        </select>

        <select
          aria-label="Filter by Period"
          value={periodFilter}
          onChange={(e) => setPeriodFilter(e.target.value)}
          className="w-full rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-1.5 text-xs text-slate-800 sm:w-auto dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-200"
        >
          <option value="">All Periods</option>
          <option value="Q4 2026">Q4 2026</option>
          <option value="Q3 2026">Q3 2026</option>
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

      {/* Evidence Table (5 columns on md+, collapsed cleanly on mobile) */}
      <div className="overflow-x-auto rounded-xl border border-[#E5E7EB] bg-white dark:border-slate-800 dark:bg-obsidian-900">
        {loading ? (
          <div className="flex items-center gap-2 p-6 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
            Loading evidence vault...
          </div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E5E7EB] bg-[#FAFAFA] font-mono text-[11px] text-slate-500 dark:border-slate-800 dark:bg-obsidian-950 dark:text-slate-400">
              <tr>
                <th className="px-3 py-3 sm:px-5">Evidence Item</th>
                <th className="hidden px-3 py-3 md:table-cell sm:px-5">Control</th>
                <th className="hidden px-3 py-3 md:table-cell sm:px-5">Owner</th>
                <th className="hidden px-3 py-3 md:table-cell sm:px-5">Version / Due</th>
                <th className="px-3 py-3 sm:px-5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB] dark:divide-slate-800">
              {items.map((ev) => (
                <tr
                  key={ev.id}
                  onClick={() => {
                    setSelected(ev);
                    setOverrideOwnerId(ev.owner_id);
                  }}
                  className="cursor-pointer transition hover:bg-slate-50 dark:hover:bg-obsidian-850/70"
                >
                  <td className="px-3 py-3 sm:px-5 sm:py-3.5">
                    <div className="font-medium text-slate-900 dark:text-slate-100">
                      <span className="mr-2 font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                        {ev.id}
                      </span>
                      {ev.title}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {ev.assessment_period} · {ev.domain}
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-slate-500 md:hidden dark:text-slate-400">
                      {ev.control_id} · {ev.owner_name} · v{ev.current_version} · Due {ev.due_date}
                    </div>
                  </td>
                  <td className="hidden px-3 py-3 font-mono text-slate-700 md:table-cell sm:px-5 sm:py-3.5 dark:text-slate-300">
                    {ev.control_id} · {ev.nist_csf_code}
                  </td>
                  <td className="hidden px-3 py-3 text-slate-700 md:table-cell sm:px-5 sm:py-3.5 dark:text-slate-300">
                    {ev.owner_name}
                  </td>
                  <td className="hidden px-3 py-3 font-mono text-[11px] text-slate-600 md:table-cell sm:px-5 sm:py-3.5 dark:text-slate-400">
                    v{ev.current_version} · {ev.due_date}
                  </td>
                  <td className="px-3 py-3 sm:px-5 sm:py-3.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusPill value={ev.status} />
                      {ev.is_expired && ev.status !== "Expired" && <StatusPill value="Expired" />}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Evidence Inspection, Version Stack & Review Drawer */}
      <SlideOverDrawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `${selected.id} — ${selected.title}` : ""}
        subtitle={
          selected
            ? `${selected.control_id} (${selected.nist_csf_code}) · Owner: ${selected.owner_name}`
            : ""
        }
        badge={selected && <StatusPill value={selected.status} />}
      >
        {selected && (
          <div className="space-y-6 text-xs">
            <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-3.5 dark:border-slate-800 dark:bg-obsidian-950">
              <p className="text-slate-700 dark:text-slate-300">{selected.description}</p>
              <div className="mt-2 flex flex-wrap gap-3 font-mono text-[11px] text-slate-500">
                <span>Period: {selected.assessment_period}</span>
                <span>Due: {selected.due_date}</span>
                {selected.expiry_date && <span>Expiry: {selected.expiry_date}</span>}
              </div>
            </div>

            {/* Immutable Version History */}
            <section className="space-y-2.5">
              <h3 className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                <GitBranch className="h-4 w-4 text-emerald-500" />
                Immutable Version History ({selected.versions.length} retained)
              </h3>
              {selected.versions.length === 0 ? (
                <p className="rounded-lg border border-dashed border-[#E5E7EB] p-3 text-slate-500 dark:border-slate-700">
                  No submissions uploaded yet (status: Requested).
                </p>
              ) : (
                selected.versions.map((ver) => (
                  <div
                    key={ver.id}
                    className="rounded-xl border border-[#E5E7EB] bg-white p-3.5 dark:border-slate-800 dark:bg-obsidian-950"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        v{ver.version_number} · {ver.submission_type}
                      </span>
                      {ver.review_decision ? (
                        <StatusPill value={ver.review_decision} />
                      ) : (
                        <StatusPill value="Submitted" />
                      )}
                    </div>
                    {ver.entry_notes && (
                      <p className="mt-1.5 text-slate-700 dark:text-slate-300">{ver.entry_notes}</p>
                    )}
                    <div className="mt-2 flex flex-wrap gap-3 font-mono text-[11px] text-slate-500">
                      <span>By: {ver.submitted_by_name}</span>
                      {ver.original_filename && (
                        <button
                          type="button"
                          onClick={async () => {
                            setError(null);
                            setFeedback(null);
                            try {
                              const saved = await downloadProtectedAttachment(
                                selected.id,
                                ver.version_number,
                                ver.original_filename ?? `${selected.id}_v${ver.version_number}`
                              );
                              setFeedback(`Downloaded ${saved.filename} (access recorded in audit log).`);
                            } catch (err) {
                              setError(
                                err instanceof GrcApiError
                                  ? err.message
                                  : "Protected attachment download failed."
                              );
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded border border-[#E5E7EB] bg-[#FAFAFA] px-2 py-0.5 text-slate-700 hover:border-emerald-500/40 hover:text-emerald-700 dark:border-slate-700 dark:bg-obsidian-900 dark:text-slate-200 dark:hover:text-emerald-400"
                        >
                          <Download className="h-3 w-3" />
                          {ver.original_filename}
                        </button>
                      )}
                      {ver.external_link && (
                        <a
                          href={ver.external_link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-emerald-700 hover:underline dark:text-emerald-400"
                        >
                          <Link2 className="h-3 w-3" />
                          Verified HTTPS Link
                        </a>
                      )}
                    </div>
                    {ver.reviewer_comment && (
                      <div className="mt-2.5 rounded-lg border border-rose-500/30 bg-rose-50/70 p-2.5 text-[11px] text-rose-800 dark:bg-rose-500/10 dark:text-rose-200">
                        <strong>{ver.reviewer_name ?? "Reviewer"}:</strong> {ver.reviewer_comment}
                      </div>
                    )}
                  </div>
                ))
              )}
            </section>

            {/* Upload Replacement / New Submission Version */}
            {!isAuditor && (
              <form
                onSubmit={handleUploadVersion}
                className="space-y-3 rounded-xl border border-[#E5E7EB] p-4 dark:border-slate-800"
              >
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                  Submit Evidence Version v{selected.current_version + 1}
                </h3>
                <select
                  value={subType}
                  onChange={(e) => setSubType(e.target.value as SubmissionType)}
                  className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-obsidian-950"
                >
                  <option value="MULTI">Multi-Modal (Notes + File + HTTPS Link)</option>
                  <option value="ENTRY">Structured Entry Only</option>
                  <option value="ATTACHMENT">File Attachment Only</option>
                  <option value="LINK">Validated HTTPS Reference Link</option>
                </select>
                <textarea
                  rows={2}
                  value={entryNotes}
                  onChange={(e) => setEntryNotes(e.target.value)}
                  placeholder="Structured entry notes / evidence summary..."
                  className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
                />
                <input
                  key={fileInputKey}
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.csv,.txt,.log,.json,.docx,.xlsx"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                  className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 font-mono dark:border-slate-700 dark:bg-obsidian-950"
                />
                <input
                  type="url"
                  value={externalLink}
                  onChange={(e) => setExternalLink(e.target.value)}
                  placeholder="https://vault.paybridge.ng/evidence/..."
                  className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 font-mono dark:border-slate-700 dark:bg-obsidian-950"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-lg bg-slate-900 py-2 font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-500 dark:text-obsidian-950"
                >
                  Append v{selected.current_version + 1} (Retain Prior Versions)
                </button>
              </form>
            )}

            {/* Reviewer Decision Box (SoD Guarded) */}
            {!isAuditor && (
              <div className="space-y-3 rounded-xl border border-[#E5E7EB] p-4 dark:border-slate-800">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                  Independent Evidence Review
                </h3>
                {isOwnerOfSelected ? (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-50 p-3 text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
                    <Lock className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      <strong>Segregation of Duties Guard:</strong> You are the assigned owner of{" "}
                      {selected.id}. Self-approval or self-rejection is blocked (HTTP 403).
                    </span>
                  </div>
                ) : (
                  <>
                    <textarea
                      rows={2}
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value)}
                      placeholder="Reviewer comment (mandatory when rejecting evidence)..."
                      className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
                    />
                    <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-3">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleReviewDecision("Under Review")}
                        className="rounded-lg border border-[#E5E7EB] py-2 font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-obsidian-800"
                      >
                        Under Review
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleReviewDecision("Accepted")}
                        className="rounded-lg bg-emerald-600 py-2 font-semibold text-white hover:bg-emerald-500"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleReviewDecision("Rejected")}
                        className="rounded-lg bg-rose-600 py-2 font-semibold text-white hover:bg-rose-500"
                      >
                        Reject
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Admin Owner Override */}
            {isAdmin && (
              <form
                onSubmit={handleOwnerOverride}
                className="space-y-2.5 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-4 dark:border-slate-800 dark:bg-obsidian-950"
              >
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                  Admin Owner Reassignment Override
                </h3>
                <select
                  value={overrideOwnerId}
                  onChange={(e) => setOverrideOwnerId(e.target.value)}
                  className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-obsidian-900"
                >
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.full_name} ({u.role})
                    </option>
                  ))}
                </select>
                <input
                  required
                  minLength={5}
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  placeholder="Override reason logged to audit trail..."
                  className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-obsidian-900"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-lg border border-[#E5E7EB] bg-white py-2 font-semibold hover:bg-slate-50 dark:border-slate-700 dark:bg-obsidian-850"
                >
                  Reassign Owner &amp; Notify
                </button>
              </form>
            )}
          </div>
        )}
      </SlideOverDrawer>

      {/* Multi-Modal Intake Drawer */}
      <SlideOverDrawer
        open={intakeOpen}
        onClose={() => setIntakeOpen(false)}
        title="Multi-Modal Case Intake & Evidence Request"
        subtitle="Auto-routes to lowest-workload domain owner and notifies all Admins + Owner."
      >
        <form onSubmit={handleIntakeSubmit} className="space-y-3.5 text-xs">
          <label className="block space-y-1">
            <span className="font-medium">Target Control</span>
            <select
              value={intakeControlId}
              onChange={(e) => setIntakeControlId(e.target.value)}
              className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
            >
              {controls.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.id} — {c.title} ({c.domain})
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="font-medium">Case / Evidence Request Title</span>
            <input
              required
              minLength={5}
              value={intakeTitle}
              onChange={(e) => setIntakeTitle(e.target.value)}
              placeholder="e.g. Q4 Privileged Switch Log Export"
              className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-medium">Description &amp; Scope</span>
            <textarea
              required
              minLength={10}
              rows={2}
              value={intakeDesc}
              onChange={(e) => setIntakeDesc(e.target.value)}
              className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="font-medium">Assessment Period</span>
              <input
                required
                value={intakePeriod}
                onChange={(e) => setIntakePeriod(e.target.value)}
                className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-medium">Deadline</span>
              <input
                required
                type="date"
                value={intakeDueDate}
                onChange={(e) => setIntakeDueDate(e.target.value)}
                className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="font-medium">Structured Entry Notes (optional)</span>
            <textarea
              rows={2}
              value={intakeNotes}
              onChange={(e) => setIntakeNotes(e.target.value)}
              className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
            />
          </label>
          <input
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.csv,.txt,.log,.json,.docx,.xlsx"
            onChange={(e) => setIntakeFile(e.target.files?.[0] ?? null)}
            className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 font-mono dark:border-slate-700 dark:bg-obsidian-950"
          />
          <input
            type="url"
            value={intakeLink}
            onChange={(e) => setIntakeLink(e.target.value)}
            placeholder="Validated https:// reference URL (optional)"
            className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 font-mono dark:border-slate-700 dark:bg-obsidian-950"
          />
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-slate-900 py-2.5 font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-500 dark:text-obsidian-950"
          >
            {submitting ? "Auto-Assigning..." : "Create Intake & Auto-Assign Owner"}
          </button>
        </form>
      </SlideOverDrawer>
    </div>
  );
}

