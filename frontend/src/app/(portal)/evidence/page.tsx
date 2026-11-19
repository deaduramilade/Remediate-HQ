import React from "react";
import { ModulePlaceholder } from "@/components/ui/ModulePlaceholder";

export default function EvidencePage() {
  return (
    <ModulePlaceholder
      routePath="/evidence"
      title="Multi-Modal Evidence Vault & Version History"
      subtitle="Manage evidence requests, structured entries, private file attachments, and validated https:// links across immutable submission versions."
      modulePhase="Route Shell · Step 1"
      accessTier="SoD Enforced (owner_id !== reviewer_id)"
      invariants={[
        "Retains all prior evidence versions (v1, v2, ...) and mandatory rejection comments permanently on replacement.",
        "Blocks Control Owners from approving or rejecting their own evidence (HTTP 403 Forbidden).",
        "Serves private attachments strictly via authorization-checked signed URLs (logs ATTACHMENT_ACCESS_DENIED on 403).",
      ]}
      plannedCapabilities={[
        "25+ seeded evidence items spanning Requested, Submitted, Under Review, Accepted, Rejected, and Expired (EV-014).",
        "EV-019 version timeline retaining v1 rejection rationale beneath v2 replacement submission.",
        "Strict https:// external link validation preventing javascript:/data: XSS vectors.",
      ]}
    />
  );
}
