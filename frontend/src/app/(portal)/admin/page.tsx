import React from "react";
import { ModulePlaceholder } from "@/components/ui/ModulePlaceholder";

export default function AdminPage() {
  return (
    <ModulePlaceholder
      routePath="/admin"
      title="Compliance Admin Triage & Governance Console"
      subtitle="Operational oversight console for reviewing incoming auto-assigned cases, overriding owner assignments, managing the Controls Catalogue, and inviting standard users."
      modulePhase="Route Shell · Step 1"
      accessTier="ADMIN / SUPER_ADMIN (12h Strict Session)"
      invariants={[
        "Enforces strict 12-hour non-sliding session lifetime for ADMIN and SUPER_ADMIN roles.",
        "Even Admins are strictly blocked by Segregation of Duties from approving their own controls or evidence.",
        "All task owner overrides and role invitations write immutable records to audit_logs.",
      ]}
      plannedCapabilities={[
        "Live triage queue of newly received cases with domain-matched auto-assignment badges.",
        "Reassign Owner override control (PATCH /api/admin/tasks/{id}/assign).",
        "Control Library CRUD and standard user management (CONTROL_OWNER, EVIDENCE_REVIEWER, READ_ONLY_AUDITOR).",
      ]}
    />
  );
}
