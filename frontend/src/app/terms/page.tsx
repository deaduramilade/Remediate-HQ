import React from "react";
import { LegalPageShell } from "@/components/compliance/LegalPageShell";

export default function TermsPage() {
  return (
    <LegalPageShell
      activePath="/terms"
      badge="MIT License & Assurance Terms"
      title="RemediateHQ Terms and Conditions of Use"
      subtitle="Evaluation boundaries, acceptable use, non-certification assurance notice, PayBridge NG non-affiliation, and governing law."
      effectiveDate="2026-11-23"
    >
      <section className="rounded-xl border border-amber-500/30 bg-amber-50/75 p-4 text-xs text-amber-950 dark:bg-amber-500/10 dark:text-amber-200">
        <strong>Non-Certification Notice:</strong> RemediateHQ supports structured control evidence
        collection, independent effectiveness testing, and CAPA tracking mapped to NIST CSF 2.0.
        Using this platform or exporting Assurance Reports does <strong>not</strong> constitute
        formal regulatory certification, CBN approval, NDPC attestation, or ISO/PCI certification.
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          1. Acceptable &amp; Prohibited Use
        </h2>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            Do not attempt to bypass Cloudflare Turnstile, Email OTP rate limits/lockouts, OAuth
            PKCE verification, or strict <span className="font-mono text-xs">24h</span> /{" "}
            <span className="font-mono text-xs">12h</span> session limits.
          </li>
          <li>
            Do not attempt to evade Segregation of Duties (<span className="font-mono text-xs">403 Forbidden</span>)
            or download protected evidence attachments without explicit RBAC/ownership authorization.
          </li>
          <li>
            Do not upload malware, executable binaries, unsafe URIs (<span className="font-mono text-xs">javascript:</span>,{" "}
            <span className="font-mono text-xs">data:</span>), or real PII/BVN/NIN/cardholder records into demonstration instances.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          2. Intellectual Property, Fictitious Dataset &amp; Trademarks
        </h2>
        <p>
          Source code is licensed under the repository <strong>MIT License</strong> (Copyright ©
          2026 GRC208 Capstone Group 2 Contributors). <strong>PayBridge NG</strong> is a purely
          fictitious Nigerian FinTech entity created solely for GRC208 demonstration; any
          resemblance to real institutions is coincidental. NIST CSF 2.0, Cloudflare, Google, and
          Microsoft remain trademarks of their respective owners.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          3. Warranty Disclaimer &amp; Governing Law
        </h2>
        <p>
          RemediateHQ is provided &ldquo;AS IS&rdquo; without warranties of merchantability or
          regulatory sufficiency. These Terms are governed by the laws of the{" "}
          <strong>Federal Republic of Nigeria</strong> (including applicable provisions of the
          Nigeria Data Protection Act 2023).
        </p>
      </section>
    </LegalPageShell>
  );
}
