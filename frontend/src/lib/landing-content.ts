import {
  Clock,
  FileCheck2,
  FlaskConical,
  KeyRound,
  Layers,
  Mail,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";

export const LANDING_NAV_LINKS = [
  { label: "Workflow", href: "#workflow" },
  { label: "Preview", href: "#controls-testing" },
  { label: "Security", href: "#security" },
  { label: "Roles", href: "#roles" },
  { label: "FAQ", href: "#faq" },
] as const;

export const PREVIEW_SCENARIOS = [
  {
    id: "untested",
    tabLabel: "Accepted ≠ Effective",
    controlId: "CTL-02",
    controlTitle: "Privileged Payment Switch Access Review",
    nistCode: "PR.AA-05",
    owner: "Core Infrastructure IAM",
    evidenceStatus: "Accepted",
    effectivenessStatus: "Not Assessed",
    artifact: "switch_pam_attestation.pdf",
    integrity: "sha256:8a4f…c91b · Verified",
  },
  {
    id: "retained",
    tabLabel: "Version History",
    controlId: "CTL-06",
    controlTitle: "Secondary Region Backup Integrity & Failover",
    nistCode: "PR.DS-11",
    owner: "Cloud Resilience Ops",
    evidenceStatus: "Submitted",
    effectivenessStatus: "Not Assessed",
    artifact: "dr_failover_drill_v2.pdf",
    integrity: "sha256:3c9e…41f0 · v1 Preserved",
  },
  {
    id: "reopened",
    tabLabel: "Overdue CAPA",
    controlId: "CTL-09",
    controlTitle: "Incident Escalation & Regulator Notification Runbook",
    nistCode: "RS.CO-02",
    owner: "Security Operations",
    evidenceStatus: "Expired",
    effectivenessStatus: "Ineffective",
    artifact: "ir_escalation_runbook.pdf",
    integrity: "FND-04 · Reopened CAPA",
  },
] as const;

export const WORKFLOW_STEPS = [
  {
    number: "01",
    title: "Map Controls",
    description: "Catalog 15+ PayBridge NG controls mapped to NIST CSF 2.0 with assigned owners.",
    tag: "Governance",
    href: "/controls",
    icon: Layers,
  },
  {
    number: "02",
    title: "Collect & Version",
    description: "Submit notes, files, or https:// links. Rejected versions stay permanently visible.",
    tag: "Evidence",
    href: "/evidence",
    icon: FileCheck2,
  },
  {
    number: "03",
    title: "Test Independently",
    description: "Reviewers verify operating proof—separate from uploads—and log conclusions.",
    tag: "Testing",
    href: "/testing",
    icon: FlaskConical,
  },
  {
    number: "04",
    title: "Fix & Verify",
    description: "Failed tests open CAPA deadlines. Verified closure emails the original submitter.",
    tag: "CAPA",
    href: "/findings",
    icon: RefreshCw,
  },
] as const;

export const SECURITY_PILLARS = [
  {
    title: "Cloudflare Turnstile",
    badge: "Edge",
    description: "Blocks bots before every OTP send, Passkey login, or session resume.",
    icon: ShieldCheck,
  },
  {
    title: "Passwordless OTP & Passkeys",
    badge: "Auth",
    description: "6-digit Email OTP (10m TTL, 3-strike lock) plus FIDO2/WebAuthn Passkeys.",
    icon: KeyRound,
  },
  {
    title: "20m / 30m Session Lock",
    badge: "Sessions",
    description: "Locks at 20m (users) or 30m (admins) for Cloudflare re-check. 24h / 12h cap.",
    icon: Clock,
  },
  {
    title: "Automated Alerts",
    badge: "Email",
    description: "Emails admins on new intake, owners on deadlines, and submitters on closure.",
    icon: Mail,
  },
] as const;

export const ROLE_TIERS = [
  {
    role: "Standard Users",
    session: "20m Lock · 24h Cap",
    summary: "Owners upload proof; Reviewers test and verify; Auditors inspect read-only.",
  },
  {
    role: "Admins",
    session: "30m Lock · 12h Cap",
    summary: "Manage controls, override task routing, and invite standard users in the Admin Console.",
  },
  {
    role: "Super-Admins",
    session: "30m Lock · 12h Cap",
    summary: "Promote roles, audit security posture, and revoke any session instantly.",
  },
] as const;
