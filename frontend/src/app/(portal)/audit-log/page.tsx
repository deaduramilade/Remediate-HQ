import React from "react";
import { ModulePlaceholder } from "@/components/ui/ModulePlaceholder";

export default function AuditLogPage() {
  return (
    <ModulePlaceholder
      routePath="/audit-log"
      title="Immutable Append-Only Audit Trail"
      subtitle="Read-only ledger recording actor identity, role, action type, target entity, summary, and WAT timestamps across all governance and security events."
      modulePhase="Route Shell · Step 1"
      accessTier="Read-Only (Auditor / Reviewer / Admin)"
      invariants={[
        "Backed by append-only audit_logs table with UPDATE and DELETE revoked from the application DB user.",
        "Captures critical security events including ATTACHMENT_ACCESS_DENIED (403), EVIDENCE_REJECTED, FINDING_REOPENED, and SESSION_REVOKED.",
        "Preserves actor attribution even across evidence replacements or task reassignments.",
      ]}
      plannedCapabilities={[
        "Searchable, filterable chronological table with JetBrains Mono timestamps and action pills.",
        "Direct navigation from audit event target IDs to the corresponding control, evidence item, or finding.",
        "Read-only enforcement across both UI and API endpoints.",
      ]}
    />
  );
}
