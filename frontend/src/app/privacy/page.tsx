import React from "react";
import Link from "next/link";
import { LegalPageShell } from "@/components/compliance/LegalPageShell";

export default function PrivacyPage() {
  return (
    <LegalPageShell
      activePath="/privacy"
      badge="NDPA 2023 & Capstone Baseline"
      title="RemediateHQ Privacy Notice"
      subtitle="How auth, RBAC metadata, evidence artifacts, and audit logs are handled for PayBridge NG."
      effectiveDate="2026-11-23"
    >
      <section className="rounded-xl border border-amber-500/30 bg-amber-50/75 p-4 text-xs text-amber-950 dark:bg-amber-500/10 dark:text-amber-200">
        <strong>Synthetic Data Only:</strong> Built for the fictitious{" "}
        <span className="font-mono">PayBridge NG</span> dataset. Never upload real BVN, NIN,
        payment cardholder, or production personal data.
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          1. Data Processed
        </h2>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Identity &amp; Role:</strong> Work email, name, RBAC tier (
            <span className="font-mono text-xs">
              CONTROL_OWNER, EVIDENCE_REVIEWER, READ_ONLY_AUDITOR, ADMIN, SUPER_ADMIN
            </span>
            ), specialty, and provider (<span className="font-mono text-xs">EMAIL_OTP</span>,{" "}
            <span className="font-mono text-xs">GOOGLE</span>,{" "}
            <span className="font-mono text-xs">MICROSOFT</span>).
          </li>
          <li>
            <strong>Session &amp; Security:</strong> HMAC OTP hashes, opaque{" "}
            <span className="font-mono text-xs">rhq_session</span> digests, Turnstile checks, and{" "}
            <span className="font-mono text-xs">20m / 30m</span> lock +{" "}
            <span className="font-mono text-xs">24h / 12h</span> session limits.
          </li>
          <li>
            <strong>GRC Records:</strong> NIST CSF 2.0 controls, evidence notes, private file
            metadata, test logs, CAPAs, and immutable{" "}
            <span className="font-mono text-xs">audit_logs</span>.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          2. Zero Ad Trackers &amp; Storage Isolation
        </h2>
        <p>
          Zero ad brokers, analytics SDKs, or external training pipelines. Attachments are
          extension/MIME-checked, stored outside public web roots, and served only via
          RBAC-verified signed URLs.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          3. NDPA 2023, 72-Hour Breach Notice &amp; Erasure
        </h2>
        <p>
          Production operators under the <strong>Nigeria Data Protection Act (NDPA 2023)</strong>{" "}
          must appoint a DPO, notify the NDPC within <strong>72 hours</strong> of qualifying
          breaches, and handle erasure via account deactivation and pseudonymization while keeping
          append-only <span className="font-mono text-xs">audit_logs</span>. See{" "}
          <Link href="/cookies" className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400">
            Cookie Notice
          </Link>{" "}
          and{" "}
          <Link href="/terms" className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400">
            Terms of Use
          </Link>
          .
        </p>
      </section>
    </LegalPageShell>
  );
}
