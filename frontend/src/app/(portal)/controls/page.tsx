import React from "react";
import { ModulePlaceholder } from "@/components/ui/ModulePlaceholder";

export default function ControlsPage() {
  return (
    <ModulePlaceholder
      routePath="/controls"
      title="Security Controls Library (NIST CSF 2.0)"
      subtitle="Catalogue of 15+ PayBridge NG security controls across Access Management, Asset Management, Backups, Incident Handling, and Governance with independent Evidence Status and Control Effectiveness columns."
      modulePhase="Route Shell · Step 1"
      accessTier="Authenticated Users (RBAC Scoped)"
      invariants={[
        "Never auto-promotes effectiveness_status to 'Effective' when evidence_status becomes 'Accepted' (e.g., CTL-02 remains Not Assessed until independently tested).",
        "Maintains NIST CSF 2.0 outcome code and mapping rationale for every control.",
        "Assigns explicit owner_id used across server-side Segregation of Duties checks.",
      ]}
      plannedCapabilities={[
        "Minimum 15 seeded controls covering Access, Assets, Backups, Incident Handling, and Governance.",
        "Filterable table (max 5-6 columns) with right-hand slide-over detail drawer.",
        "Admin-gated control creation & owner competency mapping.",
      ]}
    />
  );
}
