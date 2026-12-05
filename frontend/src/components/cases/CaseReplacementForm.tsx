"use client";

import React, { useRef, useState } from "react";
import { AlertCircle, Link2, Loader2, Paperclip, Upload, X } from "lucide-react";
import { GrcApiError, readFileAsBase64, submitEvidenceVersion } from "@/lib/grc-client";
import type { EvidenceItemRead, SubmissionType } from "@/types/grc";

interface CaseReplacementFormProps {
  caseItem: EvidenceItemRead;
  onUpdated: (updated: EvidenceItemRead) => void;
}

export function CaseReplacementForm({ caseItem, onUpdated }: CaseReplacementFormProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [notes, setNotes] = useState("");
  const [link, setLink] = useState("");
  const [fileData, setFileData] = useState<{ name: string; mime: string; base64: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nextVer = caseItem.current_version + 1;

  function clearFile() {
    setFileData(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return clearFile();
    if (file.size > 8 * 1024 * 1024) {
      setError("Attachment must be 8 MB or smaller.");
      clearFile();
      return;
    }
    try {
      setFileData({
        name: file.name,
        mime: file.type || "application/octet-stream",
        base64: await readFileAsBase64(file),
      });
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to read file.");
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanNotes = notes.trim();
    const cleanLink = link.trim();
    if (busy || (!cleanNotes && !cleanLink && !fileData)) {
      setError("Provide replacement notes, a file, or an HTTPS link.");
      return;
    }
    if (cleanLink && !cleanLink.startsWith("https://")) {
      setError("Reference link must start with https://");
      return;
    }
    const count = [Boolean(cleanNotes), Boolean(cleanLink), Boolean(fileData)].filter(Boolean).length;
    const submissionType: SubmissionType =
      count > 1 ? "MULTI" : fileData ? "ATTACHMENT" : cleanLink ? "LINK" : "ENTRY";

    setBusy(true);
    setError(null);
    try {
      const updated = await submitEvidenceVersion(caseItem.id, {
        submission_type: submissionType,
        entry_notes: cleanNotes || undefined,
        external_link: cleanLink || undefined,
        original_filename: fileData?.name,
        attachment_content_base64: fileData?.base64,
        attachment_mime_type: fileData?.mime,
      });
      setNotes("");
      setLink("");
      clearFile();
      onUpdated(updated);
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Failed to submit replacement proof.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-3 rounded-xl border border-emerald-500/30 bg-emerald-500/[0.04] p-3.5 text-xs dark:border-emerald-500/25 dark:bg-emerald-950/20"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="font-semibold text-slate-900 dark:text-slate-100">
          Upload Follow-Up / Replacement Proof (v{nextVer})
        </p>
        <span className="font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
          Prior versions retained
        </span>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-50 p-2.5 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <textarea
        rows={2}
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="Explain what was updated or add follow-up context..."
        className="w-full rounded-lg border border-[#E5E7EB] bg-white p-2.5 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-100"
      />

      <div className="space-y-2">
        <label className="block space-y-1">
          <span className="flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
            <Paperclip className="h-3 w-3 text-emerald-500" />
            Replacement File (optional, max 8 MB)
          </span>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx,.csv,.txt,.json"
            onChange={(e) => void handleFile(e)}
            className="block w-full text-[11px] text-slate-600 file:mr-2 file:rounded file:border-0 file:bg-slate-900 file:px-2.5 file:py-1 file:text-[11px] file:font-medium file:text-white dark:text-slate-300 dark:file:bg-emerald-500 dark:file:text-obsidian-950"
          />
          {fileData && (
            <div className="flex items-center justify-between rounded bg-emerald-500/10 px-2 py-1 font-mono text-[10px] text-emerald-800 dark:text-emerald-300">
              <span className="truncate">{fileData.name}</span>
              <button type="button" onClick={clearFile} aria-label="Remove file">
                <X className="h-3 w-3" />
              </button>
            </div>
          )}
        </label>

        <div className="relative">
          <Link2 className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="url"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="https://... (optional updated reference link)"
            className="h-8 w-full rounded-lg border border-[#E5E7EB] bg-white pl-8 pr-2.5 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-100"
          />
        </div>
      </div>

      <button
        type="submit"
        disabled={busy}
        className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
      >
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
        Submit Replacement Proof (v{nextVer})
      </button>
    </form>
  );
}
