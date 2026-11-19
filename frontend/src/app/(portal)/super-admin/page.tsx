import React from "react";
import { ModulePlaceholder } from "@/components/ui/ModulePlaceholder";

export default function SuperAdminPage() {
  return (
    <ModulePlaceholder
      routePath="/super-admin"
      title="Super-Admin Security & Platform Governance Console"
      subtitle="Highest-privilege governance workspace for Admin role elevation/revocation, active session kill-switch termination, and Cloudflare/SSO/OTP policy status."
      modulePhase="Route Shell · Step 1"
      accessTier="SUPER_ADMIN Only (12h Strict Session)"
      invariants={[
        "Promoting any user to ADMIN or SUPER_ADMIN immediately revokes all existing 24-hour sessions for that user_id.",
        "Session Kill-Switch immediately sets revoked_at on target user_sessions rows.",
        "Secret keys (Turnstile, OAuth, SMTP/Resend) remain strictly server-side environment variables and are never exposed in UI responses.",
      ]}
      plannedCapabilities={[
        "Admin privilege management (PATCH /api/super-admin/users/{id}/role).",
        "Active sessions inspector with one-click Revoke Session kill-switch.",
        "Health & configuration status display for Cloudflare Turnstile, Google/Microsoft SSO, and Email OTP rate limits.",
      ]}
    />
  );
}
