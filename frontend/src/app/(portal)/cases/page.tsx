"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileText,
  FolderPlus,
  Link2,
  Loader2,
  Mail,
  Paperclip,
  RefreshCw,
  Send,
  ShieldCheck,
  X,
} from "lucide-react";
import { usePortalSession } from "@/components/auth/PortalSessionProvider";
import { CaseReplacementForm } from "@/components/cases/CaseReplacementForm";
import { CaseSubmittedCelebrationModal } from "@/components/cases/CaseSubmittedCelebrationModal";
import { DownloadToast, type DownloadToastState } from "@/components/ui/DownloadToast";
import { StatusPill } from "@/components/ui/StatusPill";
import {
  downloadEvidenceAttachmentBytes,
  fetchMySubmittedCases,
  GrcApiError,
  readFileAsBase64,
  submitMultimodalIntake,
  triggerBlobDownload,
} from "@/lib/grc-client";
import type { ControlDomain, EvidenceItemRead, SubmissionType } from "@/types/grc";

const CASE_DOMAINS: { value: ControlDomain; label: string; hint: string }[] = [
  {
    value: "Access Management",
    label: "Access & Identity",
    hint: "Account permissions, MFA, unauthorized access, or role changes",
  },
  {
    value: "Incident Handling",
    label: "Security Incident & Fraud",
    hint: "Suspicious activity, payment anomalies, phishing, or operational incidents",
  },
  {
    value: "Governance",
    label: "Compliance, Privacy & Policy",
    hint: "Regulatory inquiries, NDPA/data privacy, vendor or policy compliance",
  },
  {
    value: "Asset Management",
    label: "Systems, Devices & Infrastructure",
    hint: "Hardware, certificates, cloud assets, or endpoint security cases",
  },
  {
    value: "Backups",
    label: "Backups & Business Continuity",
    hint: "Data recovery, ledger replication, or continuity requests",
  },
];

function defaultDueDateIso(daysAhead = 7): string {
  const dt = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  return dt.toISOString().slice(0, 10);
}

function caseStageIndex(status: string): number {
  if (status === "Accepted") return 3;
  if (status === "Under Review") return 2;
  if (status === "Submitted" || status === "Rejected") return 1;
  return 0;
}

export default function CasesPage() {
  const { session } = usePortalSession();
  const [cases, setCases] = useState<EvidenceItemRead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [selectedCase, setSelectedCase] = useState<EvidenceItemRead | null>(null);
  const [celebration, setCelebration] = useState<{
    item: EvidenceItemRead;
    filename: string | null;
  } | null>(null);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [downloadToast, setDownloadToast] = useState<DownloadToastState | null>(null);

  async function handleDownloadAttachment(
    evidenceId: string,
    versionNumber: number,
    fallbackFilename?: string
  ) {
    const key = `${evidenceId}-v${versionNumber}`;
    if (downloadingKey) return;
    setDownloadingKey(key);
    try {
      const { blob, filename } = await downloadEvidenceAttachmentBytes(
        evidenceId,
        versionNumber,
        fallbackFilename
      );
      triggerBlobDownload(blob, filename);
      setDownloadToast({
        id: Date.now(),
        filename,
        evidenceId,
        versionNumber,
      });
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Unable to download attachment.");
    } finally {
      setDownloadingKey(null);
    }
  }

  // Submission form state
  const [title, setTitle] = useState("");
  const [domain, setDomain] = useState<ControlDomain>("Incident Handling");
  const [description, setDescription] = useState("");
  const [dueDate, setDueDate] = useState(() => defaultDueDateIso(7));
  const [assessmentPeriod, setAssessmentPeriod] = useState("Q4 2026");
  const [entryNotes, setEntryNotes] = useState("");
  const [externalLink, setExternalLink] = useState("");
  const [attachedFile, setAttachedFile] = useState<{
    name: string;
    mimeType: string;
    size: number;
    base64: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isReadOnlyAuditor = session?.user.role === "READ_ONLY_AUDITOR";

  const loadCases = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchMySubmittedCases();
      setCases(data);
    } catch (err) {
      setError(
        err instanceof GrcApiError ? err.message : "Unable to load your submitted cases."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCases();
  }, [loadCases]);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) {
      setAttachedFile(null);
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError("Attachment must be 8 MB or smaller.");
      e.target.value = "";
      return;
    }
    try {
      const base64 = await readFileAsBase64(file);
      setAttachedFile({
        name: file.name,
        mimeType: file.type || "application/octet-stream",
        size: file.size,
        base64,
      });
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to read file.");
    }
  }

  async function handleSubmitCase(e: React.FormEvent) {
    e.preventDefault();
    if (isReadOnlyAuditor) return;
    setError(null);
    setSuccessNotice(null);

    if (title.trim().length < 5) {
      setError("Please enter a concise case title (at least 5 characters).");
      return;
    }
    if (description.trim().length < 10) {
      setError("Please describe your case in at least 10 characters.");
      return;
    }

    const hasFile = Boolean(attachedFile);
    const hasLink = Boolean(externalLink.trim());
    const hasNotes = Boolean(entryNotes.trim());
    let submissionType: SubmissionType = "ENTRY";
    if ((hasFile && hasLink) || (hasFile && hasNotes) || (hasLink && hasNotes)) {
      submissionType = "MULTI";
    } else if (hasFile) {
      submissionType = "ATTACHMENT";
    } else if (hasLink) {
      submissionType = "LINK";
    }

    setSubmitting(true);
    try {
      const created = await submitMultimodalIntake({
        domain,
        title: title.trim(),
        description: description.trim(),
        assessment_period: assessmentPeriod.trim() || "Q4 2026",
        due_date: dueDate,
        submission_type: submissionType,
        entry_notes: entryNotes.trim() || description.trim(),
        external_link: externalLink.trim() || undefined,
        original_filename: attachedFile?.name,
        attachment_content_base64: attachedFile?.base64,
        attachment_mime_type: attachedFile?.mimeType,
      });

      const submittedFilename = attachedFile?.name ?? null;
      setCases((prev) => [created, ...prev]);
      setCelebration({ item: created, filename: submittedFilename });
      setTitle("");
      setDescription("");
      setEntryNotes("");
      setExternalLink("");
      setAttachedFile(null);
      setSuccessNotice(
        `Case ${created.id} submitted and automatically assigned to ${created.owner_name}. Compliance Admins and the assigned handler have been notified by email.`
      );
    } catch (err) {
      setError(
        err instanceof GrcApiError ? err.message : "Unable to submit case right now."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-emerald-700 dark:text-emerald-400">
            Case Submission &amp; Intake Portal
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            Submit &amp; Track Cases
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Submit a compliance, security, or operational case with supporting files or links.
            Every submission is auto-assigned and tracked through verified resolution.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadCases()}
            disabled={loading}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-obsidian-900 dark:text-slate-200 dark:hover:bg-obsidian-850"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <Link
            href="/messages?to=team:compliance"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-500/20 dark:text-emerald-300"
          >
            <Mail className="h-3.5 w-3.5" />
            Message Compliance Team
          </Link>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-50 p-3.5 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {successNotice && (
        <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-900 dark:text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{successNotice}</span>
        </div>
      )}

      {/* Main Split Grid */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left: Submit New Case Form */}
        <section className="rounded-2xl border border-[#E5E7EB] bg-white/95 p-5 shadow-sm backdrop-blur-md xl:col-span-5 dark:border-white/[0.10] dark:bg-[#0D1017]/85">
          <div className="flex items-center gap-2.5 border-b border-[#E5E7EB] pb-3.5 dark:border-white/[0.08]">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <FolderPlus className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                Submit a New Case
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Multi-modal intake · Auto-routed by domain &amp; workload
              </p>
            </div>
          </div>

          {isReadOnlyAuditor ? (
            <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-800 dark:text-amber-200">
              Read-only auditor accounts cannot submit new intake cases.
            </div>
          ) : (
            <form onSubmit={handleSubmitCase} className="mt-4 space-y-4">
              <label className="block space-y-1.5 text-xs">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  Case Title <span className="text-rose-500">*</span>
                </span>
                <input
                  type="text"
                  required
                  minLength={5}
                  maxLength={200}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Unauthorized settlement API access review"
                  className="h-10 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-100"
                />
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block space-y-1.5 text-xs">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    Case Category
                  </span>
                  <select
                    value={domain}
                    onChange={(e) => setDomain(e.target.value as ControlDomain)}
                    className="h-10 w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-100"
                  >
                    {CASE_DOMAINS.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1.5 text-xs">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    Target Due Date
                  </span>
                  <input
                    type="date"
                    required
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="h-10 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 font-mono text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-100"
                  />
                </label>
              </div>

              <p className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600 dark:bg-obsidian-950/70 dark:text-slate-400">
                {CASE_DOMAINS.find((d) => d.value === domain)?.hint}
              </p>

              <label className="block space-y-1.5 text-xs">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  Case Details &amp; Impact <span className="text-rose-500">*</span>
                </span>
                <textarea
                  required
                  minLength={10}
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Explain what happened, affected systems or accounts, and what action or verification is needed..."
                  className="w-full rounded-lg border border-[#E5E7EB] bg-white p-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-100"
                />
              </label>

              {/* Multi-modal Proof Section */}
              <div className="space-y-3 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-3.5 dark:border-slate-800 dark:bg-obsidian-950/70">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Supporting Evidence (Optional)
                </p>

                <label className="block space-y-1 text-xs">
                  <span className="flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
                    <Paperclip className="h-3.5 w-3.5 text-emerald-500" />
                    Attach File (PDF, PNG, JPG, DOCX, CSV · max 8 MB)
                  </span>
                  <input
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx,.csv,.txt,.json"
                    onChange={(e) => void handleFileSelect(e)}
                    className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-slate-900 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-white hover:file:bg-slate-800 dark:text-slate-300 dark:file:bg-emerald-500 dark:file:text-obsidian-950"
                  />
                  {attachedFile && (
                    <div className="mt-1 flex items-center justify-between rounded-md bg-emerald-500/10 px-2.5 py-1 text-[11px] text-emerald-800 dark:text-emerald-300">
                      <span className="truncate font-mono">
                        {attachedFile.name} ({Math.max(1, Math.round(attachedFile.size / 1024))} KB)
                      </span>
                      <button
                        type="button"
                        onClick={() => setAttachedFile(null)}
                        className="ml-2 text-slate-500 hover:text-rose-500"
                        aria-label="Remove attachment"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </label>

                <label className="block space-y-1 text-xs">
                  <span className="flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
                    <Link2 className="h-3.5 w-3.5 text-emerald-500" />
                    Reference Link (HTTPS)
                  </span>
                  <input
                    type="url"
                    value={externalLink}
                    onChange={(e) => setExternalLink(e.target.value)}
                    placeholder="https://..."
                    className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-100"
                  />
                </label>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block space-y-1 text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      Assessment Period
                    </span>
                    <input
                      type="text"
                      value={assessmentPeriod}
                      onChange={(e) => setAssessmentPeriod(e.target.value)}
                      placeholder="Q4 2026"
                      className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 font-mono text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-100"
                    />
                  </label>
                  <label className="block space-y-1 text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      Extra Context Note
                    </span>
                    <input
                      type="text"
                      value={entryNotes}
                      onChange={(e) => setEntryNotes(e.target.value)}
                      placeholder="Optional note for reviewer"
                      className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-100"
                    />
                  </label>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                Submit Case for Review
              </button>
            </form>
          )}
        </section>

        {/* Right: My Submitted Cases Tracker */}
        <section className="rounded-2xl border border-[#E5E7EB] bg-white/95 p-5 shadow-sm backdrop-blur-md xl:col-span-7 dark:border-white/[0.10] dark:bg-[#0D1017]/85">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] pb-3.5 dark:border-white/[0.08]">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                My Submitted Cases ({cases.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Click any case to inspect status, assigned handler, and verified resolution.
              </p>
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-16 text-xs text-slate-500 dark:text-slate-400">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-emerald-500" />
              Loading your submitted cases...
            </div>
          ) : cases.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-obsidian-850">
                <FileText className="h-5 w-5" />
              </div>
              <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
                No cases submitted yet
              </p>
              <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
                Use the form on the left to submit your first case. Once submitted, you can
                track every review step and read the completed solution right here.
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {cases.map((item) => {
                const stage = caseStageIndex(item.status);
                const latestVersion =
                  item.versions.length > 0 ? item.versions[item.versions.length - 1] : null;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedCase(item)}
                    className="block w-full rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-4 text-left transition hover:border-emerald-500/40 hover:bg-white dark:border-slate-800 dark:bg-obsidian-950/75 dark:hover:border-emerald-500/40 dark:hover:bg-obsidian-900"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                            {item.id}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {item.control_id} · {item.assessment_period}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {item.title}
                        </p>
                      </div>
                      <StatusPill value={item.status} />
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>
                        Assigned to{" "}
                        <strong className="font-medium text-slate-800 dark:text-slate-200">
                          {item.owner_name}
                        </strong>
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono">
                        <Clock className="h-3 w-3" />
                        Due {item.due_date}
                      </span>
                    </div>

                    {/* Compact 3-step Progress Indicator */}
                    <div className="mt-3 grid grid-cols-3 gap-1.5">
                      {["Submitted", "Under Review", "Accepted / Resolved"].map((label, idx) => {
                        const active = stage >= idx + 1;
                        return (
                          <div key={label} className="space-y-1">
                            <div
                              className={`h-1.5 rounded-full ${
                                active
                                  ? "bg-emerald-500"
                                  : "bg-slate-200 dark:bg-slate-800"
                              }`}
                            />
                            <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                              {label}
                            </p>
                          </div>
                        );
                      })}
                    </div>

                    {latestVersion?.reviewer_comment && (
                      <div className="mt-3 rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-3 py-2 text-xs text-slate-700 dark:text-slate-300">
                        <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                          Reviewer Update:{" "}
                        </span>
                        {latestVersion.reviewer_comment}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Right-Hand Slide-Over Case Detail Drawer */}
      {selectedCase && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-sm"
          onClick={() => setSelectedCase(null)}
        >
          <div
            className="flex h-full w-full max-w-lg flex-col border-l border-[#E5E7EB] bg-white p-6 shadow-2xl dark:border-white/[0.12] dark:bg-[#0A0C12]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#E5E7EB] pb-4 dark:border-white/[0.08]">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    {selectedCase.id}
                  </span>
                  <StatusPill value={selectedCase.status} />
                </div>
                <h3 className="mt-1.5 text-base font-semibold text-slate-900 dark:text-slate-50">
                  {selectedCase.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCase(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-obsidian-850"
                aria-label="Close case details"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 flex-1 space-y-5 overflow-y-auto pr-1 text-xs">
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-3.5 dark:border-slate-800 dark:bg-obsidian-950">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-500">
                    Assigned Handler
                  </p>
                  <p className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                    {selectedCase.owner_name}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-500">
                    Target Due Date
                  </p>
                  <p className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {selectedCase.due_date}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-500">
                    Mapped Control
                  </p>
                  <p className="mt-0.5 font-mono text-slate-800 dark:text-slate-200">
                    {selectedCase.control_id}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-500">
                    Assessment Period
                  </p>
                  <p className="mt-0.5 font-mono text-slate-800 dark:text-slate-200">
                    {selectedCase.assessment_period}
                  </p>
                </div>
              </div>

              <div>
                <p className="font-semibold text-slate-900 dark:text-slate-100">
                  Case Description
                </p>
                <p className="mt-1.5 whitespace-pre-wrap leading-relaxed text-slate-600 dark:text-slate-300">
                  {selectedCase.description}
                </p>
              </div>

              <div>
                <p className="font-semibold text-slate-900 dark:text-slate-100">
                  Submission &amp; Review Timeline ({selectedCase.versions.length})
                </p>
                <div className="mt-2 space-y-2.5">
                  {selectedCase.versions.map((ver) => (
                    <div
                      key={ver.id}
                      className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-3.5 dark:border-slate-800 dark:bg-obsidian-950"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                          v{ver.version_number} · {ver.submission_type}
                        </span>
                        <span className="font-mono text-[10px] text-slate-500">
                          {new Date(ver.submitted_at).toLocaleString()}
                        </span>
                      </div>
                      {ver.entry_notes && (
                        <p className="mt-1.5 text-slate-700 dark:text-slate-300">
                          {ver.entry_notes}
                        </p>
                      )}
                      {ver.original_filename && (
                        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                            <Paperclip className="h-3 w-3" />
                            {ver.original_filename}
                          </span>
                          <button
                            type="button"
                            disabled={downloadingKey === `${selectedCase.id}-v${ver.version_number}`}
                            onClick={() =>
                              void handleDownloadAttachment(
                                selectedCase.id,
                                ver.version_number,
                                ver.original_filename || undefined
                              )
                            }
                            className="inline-flex items-center gap-1 rounded border border-[#E5E7EB] bg-white px-2 py-0.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 dark:border-slate-700 dark:bg-obsidian-900 dark:text-emerald-400"
                          >
                            {downloadingKey === `${selectedCase.id}-v${ver.version_number}` ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Download className="h-3 w-3" />
                            )}
                            Download
                          </button>
                        </div>
                      )}
                      {ver.external_link && (
                        <a
                          href={ver.external_link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1.5 flex items-center gap-1 text-[11px] font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                        >
                          <ExternalLink className="h-3 w-3" />
                          {ver.external_link}
                        </a>
                      )}
                      {ver.reviewer_comment && (
                        <div className="mt-2.5 rounded-lg border border-emerald-500/25 bg-emerald-500/10 p-2.5 text-emerald-900 dark:text-emerald-200">
                          <div className="flex items-center gap-1.5 font-semibold">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            {ver.review_decision || "Reviewer Note"}
                            {ver.reviewer_name ? ` · ${ver.reviewer_name}` : ""}
                          </div>
                          <p className="mt-1 leading-relaxed">{ver.reviewer_comment}</p>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {!isReadOnlyAuditor && selectedCase.status !== "Accepted" && (
                <CaseReplacementForm
                  caseItem={selectedCase}
                  onUpdated={(updated) => {
                    setSelectedCase(updated);
                    setCases((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
                    setSuccessNotice(
                      `Submitted replacement proof v${updated.current_version} for ${updated.id}. Prior versions and reviewer comments remain preserved.`
                    );
                  }}
                />
              )}
            </div>

            <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#E5E7EB] pt-4 dark:border-white/[0.08]">
              <Link
                href={`/messages?to=team:compliance&subject=${encodeURIComponent(
                  `Case Follow-Up: ${selectedCase.id} — ${selectedCase.title}`
                )}`}
                className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
              >
                <Mail className="h-3.5 w-3.5" />
                Message Compliance Team
              </Link>
              <button
                type="button"
                onClick={() => setSelectedCase(null)}
                className="inline-flex h-10 items-center justify-center rounded-lg border border-[#E5E7EB] px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-obsidian-850"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <CaseSubmittedCelebrationModal
        caseItem={celebration?.item ?? null}
        uploadedFilename={celebration?.filename ?? null}
        onInspectCase={(item) => setSelectedCase(item)}
        onClose={() => setCelebration(null)}
      />

      <DownloadToast
        toast={downloadToast}
        onDismiss={() => setDownloadToast(null)}
      />
    </div>
  );
}
