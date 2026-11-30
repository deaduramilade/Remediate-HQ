import React from "react";
import { LegalPageShell } from "@/components/compliance/LegalPageShell";

export default function TermsPage() {
  return (
    <LegalPageShell
      activePath="/terms"
      badge="MIT License & Assurance Terms"
      title="RemediateHQ Terms of Use"
      subtitle="Platform assurance scope, security boundaries, acceptable use, and governing law for remediatehq.tech."
      effectiveDate="2026-11-30"
    >
      <section className="rounded-xl border border-amber-500/30 bg-amber-50/75 p-4 text-xs text-amber-950 dark:bg-amber-500/10 dark:text-amber-200">
        <strong>Non-Certification Notice:</strong> RemediateHQ supports structured control
        evidence management, independent operating effectiveness testing, and CAPA remediation
        mapped to NIST CSF 2.0. Completing workflows or exporting reports does{" "}
        <strong>not</strong> constitute legal advice, CBN approval, NDPC attestation, or formal
        ISO/PCI regulatory certification.
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          1. Access Governance &amp; Acceptable Use
        </h2>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            New accounts are provisioned with least-privilege standard access. Elevated Admin and
            Super-Admin roles are granted exclusively by authorized Super-Admins.
          </li>
          <li>
            Do not attempt to bypass Cloudflare Turnstile, FIDO2/WebAuthn passkey verification,
            single-use recovery code checks, dual-control break-glass approvals, or session
            retention policies. Unauthorized role-tampering during recovery triggers immediate
            account lockdown and security escalation.
          </li>
          <li>
            Do not circumvent Segregation of Duties (<span className="font-mono text-xs">403 Forbidden</span>)
            on evidence review, effectiveness testing, finding closure, or compromise unlock
            workflows.
          </li>
          <li>
            Do not upload malware, executable scripts, unsafe URIs (
            <span className="font-mono text-xs">javascript:</span>,{" "}
            <span className="font-mono text-xs">data:</span>), or unauthorized regulated personal
            identifiers.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          2. Intellectual Property &amp; License
        </h2>
        <p>
          RemediateHQ is released under the <strong>MIT License</strong> (© 2026 RemediateHQ /
          GRC208 Capstone Group 2). NIST CSF 2.0, Cloudflare Turnstile, and FIDO2/WebAuthn are
          trademarks of their respective owners.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          3. Disclaimer &amp; Governing Law
        </h2>
        <p>
          The platform is provided &ldquo;AS IS&rdquo; without regulatory or fitness warranties and
          is governed by the laws of the <strong>Federal Republic of Nigeria</strong>, including the
          Nigeria Data Protection Act (NDPA 2023).
        </p>
      </section>
    </LegalPageShell>
  );
}
