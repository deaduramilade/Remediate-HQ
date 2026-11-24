import React from "react";
import { LegalPageShell } from "@/components/compliance/LegalPageShell";

export default function TermsPage() {
  return (
    <LegalPageShell
      activePath="/terms"
      badge="MIT License & Assurance Terms"
      title="RemediateHQ Terms of Use"
      subtitle="Assurance boundaries, acceptable use, PayBridge NG non-affiliation, and governing law."
      effectiveDate="2026-11-23"
    >
      <section className="rounded-xl border border-amber-500/30 bg-amber-50/75 p-4 text-xs text-amber-950 dark:bg-amber-500/10 dark:text-amber-200">
        <strong>Non-Certification Notice:</strong> RemediateHQ aids control evidence, testing, and
        CAPA tracking mapped to NIST CSF 2.0. Reports do <strong>not</strong> constitute CBN
        approval, NDPC attestation, or ISO/PCI certification.
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          1. Acceptable Use
        </h2>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            Do not bypass Turnstile, OTP rate limits, PKCE checks, or{" "}
            <span className="font-mono text-xs">20m / 30m</span> lock and{" "}
            <span className="font-mono text-xs">24h / 12h</span> session limits.
          </li>
          <li>
            Do not bypass Segregation of Duties (<span className="font-mono text-xs">403 Forbidden</span>)
            or private attachment authorization controls.
          </li>
          <li>
            Do not upload malware, unsafe URIs (<span className="font-mono text-xs">javascript:</span>,{" "}
            <span className="font-mono text-xs">data:</span>), or real PII, BVN, NIN, or card data.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          2. License &amp; Dataset Notice
        </h2>
        <p>
          Licensed under the <strong>MIT License</strong> (© 2026 GRC208 Capstone Group 2).{" "}
          <strong>PayBridge NG</strong> is a fictitious Nigerian FinTech dataset; any real-world
          resemblance is coincidental. NIST CSF 2.0, Cloudflare, Google, and Microsoft belong to their
          respective owners.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          3. Disclaimer &amp; Governing Law
        </h2>
        <p>
          Provided &ldquo;AS IS&rdquo; without regulatory or fitness warranties, governed by the laws
          of the <strong>Federal Republic of Nigeria</strong> (including NDPA 2023).
        </p>
      </section>
    </LegalPageShell>
  );
}
