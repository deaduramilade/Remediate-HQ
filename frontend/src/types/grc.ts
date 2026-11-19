export type UserRole =
  | "CONTROL_OWNER"
  | "EVIDENCE_REVIEWER"
  | "READ_ONLY_AUDITOR"
  | "ADMIN"
  | "SUPER_ADMIN";

export type EvidenceStatus =
  | "Requested"
  | "Submitted"
  | "Under Review"
  | "Accepted"
  | "Rejected"
  | "Expired";

export type EffectivenessStatus = "Not Assessed" | "Effective" | "Ineffective";

export type FindingSeverity = "Low" | "Medium" | "High" | "Critical";

export type FindingStatus =
  | "Open"
  | "Remediation Submitted"
  | "Closed"
  | "Reopened";

export interface ControlRecord {
  id: string;
  title: string;
  domain:
    | "Access Management"
    | "Asset Management"
    | "Backups"
    | "Incident Handling"
    | "Governance";
  nistCsfCode: string;
  ownerName: string;
  evidenceStatus: EvidenceStatus;
  effectivenessStatus: EffectivenessStatus;
}
