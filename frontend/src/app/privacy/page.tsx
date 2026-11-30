import React from "react";
import Link from "next/link";
import { LegalPageShell } from "@/components/compliance/LegalPageShell";

export default function PrivacyPage() {
  return (
    <LegalPageShell
      activePath="/privacy"
      badge="NDPA 2023 Aligned"
      title="RemediateHQ Privacy Notice"
      subtitle="How identity credentials, role metadata, compliance evidence, and immutable audit trails are processed on remediatehq.tech."
      effectiveDate="2026-11-30"
    >
      <section className="rounded-xl border border-emerald-500/30 bg-emerald-50/75 p-4 text-xs text-emerald-950 dark:bg-emerald-500/10 dark:text-emerald-200">
        <strong>Data Minimization &amp; Private Isolation:</strong> RemediateHQ collects only the
        minimum identity, authentication, and compliance assurance records needed to operate the
        platform. Never upload prohibited consumer secrets, raw cardholder PANs, or unauthorized
        personal data.
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          1. Information Processed
        </h2>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Account &amp; Access Control:</strong> Work email address, display name,
            Super-Admin-assigned RBAC tier, domain specialty, and authentication method (
            <span className="font-mono text-xs">PASSKEY</span> or{" "}
            <span className="font-mono text-xs">EMAIL_OTP</span>).
          </li>
          <li>
            <strong>Cryptographic Auth &amp; Security Telemetry:</strong> FIDO2/WebAuthn public
            keys, salted HMAC digests for 6-digit OTPs and single-use recovery codes (plaintext
            codes are never stored), opaque session token digests, client IP/device metadata for
            security alerts, and Cloudflare Turnstile verification signals.
          </li>
          <li>
            <strong>Compliance Assurance Records:</strong> NIST CSF 2.0 controls, immutable
            evidence versions, private attachment metadata, independent effectiveness tests,
            remediation CAPAs, and append-only{" "}
            <span className="font-mono text-xs">audit_logs</span>.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          2. Zero Ad Trackers &amp; Private Evidence Storage
        </h2>
        <p>
          RemediateHQ uses zero advertising trackers, behavioral analytics brokers, or third-party
          AI training pipelines. Uploaded compliance attachments are extension- and MIME-validated,
          stored outside public web roots, and delivered exclusively through authenticated,
          role-verified signed downloads.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          3. NDPA 2023, Breach Notification &amp; Retention
        </h2>
        <p>
          Operations align with the <strong>Nigeria Data Protection Act (NDPA 2023)</strong>,
          including 72-hour breach notification procedures for qualifying incidents and account
          deactivation/pseudonymization workflows that preserve immutable compliance{" "}
          <span className="font-mono text-xs">audit_logs</span>. See our{" "}
          <Link
            href="/cookies"
            className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
          >
            Cookie Notice
          </Link>{" "}
          and{" "}
          <Link
            href="/terms"
            className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
          >
            Terms of Use
          </Link>
          .
        </p>
      </section>
    </LegalPageShell>
  );
}
