import React from "react";
import Link from "next/link";
import { LegalPageShell } from "@/components/compliance/LegalPageShell";

export default function PrivacyPage() {
  return (
    <LegalPageShell
      activePath="/privacy"
      badge="NDPA 2023 & Capstone Baseline"
      title="RemediateHQ Privacy Notice"
      subtitle="How RemediateHQ handles authentication, RBAC role metadata, evidence artifacts, and audit logs for the synthetic PayBridge NG dataset."
      effectiveDate="2026-11-23"
    >
      <section className="rounded-xl border border-amber-500/30 bg-amber-50/75 p-4 text-xs text-amber-950 dark:bg-amber-500/10 dark:text-amber-200">
        <strong>Synthetic Evaluation Scope:</strong> RemediateHQ operates by default with the
        fictitious Nigerian FinTech dataset (<span className="font-mono">PayBridge NG</span>). Do
        not upload real customer BVN/NIN numbers, live payment cardholder records, or production
        personal data into evaluation instances.
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          1. Categories of Information Processed
        </h2>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Identity &amp; Role Metadata:</strong> Work email, full name, RBAC tier (
            <span className="font-mono text-xs">
              CONTROL_OWNER, EVIDENCE_REVIEWER, READ_ONLY_AUDITOR, ADMIN, SUPER_ADMIN
            </span>
            ), domain specialty, and auth provider (<span className="font-mono text-xs">EMAIL_OTP</span>,{" "}
            <span className="font-mono text-xs">GOOGLE</span>,{" "}
            <span className="font-mono text-xs">MICROSOFT</span>).
          </li>
          <li>
            <strong>Session &amp; Edge Artifacts:</strong> Pepper-salted SHA-256 OTP digests, opaque{" "}
            <span className="font-mono text-xs">rhq_session</span> digests, Cloudflare Turnstile
            verification checks, and strict creation/expiration timestamps (<span className="font-mono text-xs">24h</span>{" "}
            User / <span className="font-mono text-xs">12h</span> Admin).
          </li>
          <li>
            <strong>Compliance &amp; Audit Records:</strong> NIST CSF 2.0 controls, evidence notes,
            private attachment metadata, test records, CAPA findings, and append-only{" "}
            <span className="font-mono text-xs">audit_logs</span>.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          2. Zero Advertising Trackers &amp; Private Storage Isolation
        </h2>
        <p>
          RemediateHQ makes zero calls to advertising brokers, behavioral trackers, or external model
          training pipelines. Uploaded attachments are sanitized against path traversal, validated
          for allowed extensions/MIME types, and stored outside public web roots accessible only via
          RBAC-verified signed links.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          3. NDPA 2023 Rights, 72-Hour Breach SOP &amp; Immutable Audit Logs
        </h2>
        <p>
          Under the <strong>Nigeria Data Protection Act (NDPA 2023)</strong>, live deployments must
          appoint a Data Protection Officer (DPO), notify the Nigeria Data Protection Commission
          (NDPC) within <strong>72 hours</strong> of a qualifying personal data breach, and fulfill
          erasure requests via account deactivation and profile pseudonymization while preserving
          append-only regulatory <span className="font-mono text-xs">audit_logs</span>.
        </p>
        <p>
          See{" "}
          <Link href="/cookies" className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400">
            Cookie Notice
          </Link>{" "}
          and{" "}
          <Link href="/terms" className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400">
            Terms of Use
          </Link>{" "}
          for session cookie rules and licensing details.
        </p>
      </section>
    </LegalPageShell>
  );
}
