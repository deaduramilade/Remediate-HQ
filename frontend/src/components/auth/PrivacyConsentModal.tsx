"use client";

import React, { useState } from "react";
import { AlertCircle, CheckCircle2, FileSignature, Loader2, ShieldCheck } from "lucide-react";
import { GrcApiError, signPrivacyAgreement } from "@/lib/grc-client";
import type { SessionInfoResponse } from "@/types/grc";

interface PrivacyConsentModalProps {
  session: SessionInfoResponse;
  onSigned: () => Promise<void>;
}

export function PrivacyConsentModal({ session, onSigned }: PrivacyConsentModalProps) {
  const [signedName, setSignedName] = useState("");
  const [acceptedProcessing, setAcceptedProcessing] = useState(false);
  const [acceptedConfidentiality, setAcceptedConfidentiality] = useState(false);
  const [acceptedRights, setAcceptedRights] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSubmit =
    acceptedProcessing &&
    acceptedConfidentiality &&
    acceptedRights &&
    signedName.trim().length >= 2 &&
    !submitting;

  async function handleSign(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      await signPrivacyAgreement({
        signed_name: signedName.trim(),
        accepted_data_processing: acceptedProcessing,
        accepted_confidentiality: acceptedConfidentiality,
        accepted_data_rights: acceptedRights,
      });
      await onSigned();
    } catch (err) {
      setError(
        err instanceof GrcApiError
          ? err.message
          : "Unable to record your signed agreement. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="privacy-agreement-title"
    >
      <form
        onSubmit={handleSign}
        className="w-full max-w-lg space-y-4 rounded-2xl border border-emerald-500/35 bg-white/95 p-5 shadow-2xl backdrop-blur-xl sm:p-6 dark:border-emerald-500/30 dark:bg-[#0D1017]/95"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            NDPA 2023 &amp; GDPR · v1.0
          </span>
          <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
            Mandatory Before Upload
          </span>
        </div>

        <div>
          <h2
            id="privacy-agreement-title"
            className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-50"
          >
            Data Use &amp; Privacy Agreement
          </h2>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Review and digitally sign this global privacy &amp; data-use acknowledgement to
            protect both your uploaded data and our compliance services.
          </p>
        </div>

        <div className="max-h-44 space-y-2.5 overflow-y-auto rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-3.5 text-xs leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-obsidian-950 dark:text-slate-300">
          <p className="font-semibold text-slate-900 dark:text-slate-100">
            1. Lawful Processing &amp; Data Protection (NDPA 2023 / GDPR)
          </p>
          <p>
            RemediateHQ processes your account identity, session security metadata, and
            uploaded case files or links strictly for authorized compliance assurance,
            remediation tracking, and regulatory auditability. Data is isolated in private
            storage and protected in transit (TLS) and at rest.
          </p>
          <p className="font-semibold text-slate-900 dark:text-slate-100">
            2. Upload Confidentiality &amp; Assurance Scope
          </p>
          <p>
            You confirm you are authorized to submit any files, notes, or links you upload and
            will not submit unlawful or malicious payloads. RemediateHQ supports structured
            compliance assurance and does not automatically confer legal or regulatory
            certification.
          </p>
          <p className="font-semibold text-slate-900 dark:text-slate-100">
            3. Your Data Export &amp; Erasure Rights
          </p>
          <p>
            You may request an authenticated export of your personal data anytime in Settings
            (released for 7 days with daily reminders after Super-Admin or DPO approval), erase
            personal data, or permanently delete your account. To comply with financial
            audit-retention laws, immutable GRC audit logs are pseudonymized as &ldquo;Deleted
            User&rdquo; upon account deletion.
          </p>
        </div>

        <div className="space-y-2 text-xs">
          <label className="flex cursor-pointer items-start gap-2.5 text-slate-700 dark:text-slate-200">
            <input
              type="checkbox"
              checked={acceptedProcessing}
              onChange={(e) => setAcceptedProcessing(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            <span>I accept the Data Processing &amp; Privacy Notice (NDPA 2023 / GDPR).</span>
          </label>
          <label className="flex cursor-pointer items-start gap-2.5 text-slate-700 dark:text-slate-200">
            <input
              type="checkbox"
              checked={acceptedConfidentiality}
              onChange={(e) => setAcceptedConfidentiality(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            <span>I confirm upload authority, confidentiality, and non-certification scope.</span>
          </label>
          <label className="flex cursor-pointer items-start gap-2.5 text-slate-700 dark:text-slate-200">
            <input
              type="checkbox"
              checked={acceptedRights}
              onChange={(e) => setAcceptedRights(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            <span>I acknowledge my Data Export (DSAR) and verified Erasure / Pseudonymization rights.</span>
          </label>
        </div>

        <label className="block space-y-1.5 text-xs">
          <span className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
            <FileSignature className="h-3.5 w-3.5 text-emerald-500" />
            Type Your Full Name to Sign{" "}
            <span className="font-mono font-normal text-slate-500 dark:text-slate-400">
              ({session.user.full_name})
            </span>
          </span>
          <input
            type="text"
            required
            value={signedName}
            onChange={(e) => setSignedName(e.target.value)}
            placeholder={session.user.full_name}
            className="h-10 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-obsidian-950 dark:text-slate-100"
          />
        </label>

        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-rose-500/35 bg-rose-50 p-3 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={!canSubmit}
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm dark:bg-emerald-500 dark:text-obsidian-950 dark:hover:bg-emerald-400"
        >
          {submitting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <CheckCircle2 className="h-4 w-4" />
          )}
          Sign &amp; Accept Agreement
        </button>
      </form>
    </div>
  );
}
