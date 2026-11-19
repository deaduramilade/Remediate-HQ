import React from "react";
import { ModulePlaceholder } from "@/components/ui/ModulePlaceholder";

export default function ReportsPage() {
  return (
    <ModulePlaceholder
      routePath="/reports"
      title="Evidence Index & Assurance Reports"
      subtitle="Filterable executive reporting by owner, assessment period, and status with live database-derived CSV/PDF exports."
      modulePhase="Route Shell · Step 1"
      accessTier="Authenticated Users & Auditors"
      invariants={[
        "Exported Evidence Index and Assurance Report totals match live underlying PostgreSQL records 100%.",
        "Every report header and export embeds the GRC208 non-certification assurance disclaimer.",
        "No unauthenticated export endpoints or public attachment links.",
      ]}
      plannedCapabilities={[
        "Live SQL aggregation summary across controls, evidence statuses, effectiveness breakdown, and CAPAs.",
        "Filters by owner_id, assessment_period, and status.",
        "GET /api/reports/export?type=evidence_index|assurance_report&format=csv|pdf integration.",
      ]}
    />
  );
}
