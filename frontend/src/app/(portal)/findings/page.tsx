import React from "react";
import { ModulePlaceholder } from "@/components/ui/ModulePlaceholder";

export default function FindingsPage() {
  return (
    <ModulePlaceholder
      routePath="/findings"
      title="Audit Findings & Corrective Actions (CAPA)"
      subtitle="Track control gaps linked to failed effectiveness tests with severity levels, corrective action plans, due dates, remediation proof, verification closure, and reopen workflows."
      modulePhase="Route Shell · Step 1"
      accessTier="SoD Verification Guard (owner_id !== verified_by)"
      invariants={[
        "Requires authorized independent verification before closing any finding (403 if owner_id === current_user.id).",
        "Supports reopening inadequately remediated findings with a mandatory reopen_reason (e.g., FND-04).",
        "Automatically emails the original submitter (raised_by) with the verified solution upon closure.",
      ]}
      plannedCapabilities={[
        "Minimum 8 seeded PayBridge NG findings across Open, Remediation Submitted, Closed, and Reopened.",
        "Overdue CAPA highlighting and deadline tracking (FND-04).",
        "Remediation proof attachment, https:// link, and audit trail logging.",
      ]}
    />
  );
}
