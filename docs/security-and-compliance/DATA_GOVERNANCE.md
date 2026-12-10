# Data Governance — RemediateHQ (PayBridge NG)

> **Category:** Security & Compliance · **Repository:** `https://github.com/deaduramilade/Remediate-HQ`

## 1. Data Governance Principles

RemediateHQ treats compliance evidence, audit trails, and session telemetry as regulated assurance records governed by least privilege, strict data minimization, integrity preservation, and explicit segregation of duties.

* **Synthetic Boundary in Capstone Mode:** All built-in seeded records (`CTL-01`..`CTL-15`, `EV-001`..`EV-025`, `FND-01`..`FND-08`, `@paybridge.ng` personas) are strictly fictitious **PayBridge NG** synthetic records. Real BVN/NIN records, PAN cardholder data, or confidential production documents must never be uploaded to development/capstone instances.

---

## 2. Data Classification & Storage Handling

| Data Category | Storage Location | Protection & Retention Controls |
| :--- | :--- | :--- |
| **User Accounts & Roles** | PostgreSQL `users` table | Role-constrained (`CONTROL_OWNER`, `EVIDENCE_REVIEWER`, `READ_ONLY_AUDITOR`, `ADMIN`, `SUPER_ADMIN`); Super-Admin controlled privilege elevation. |
| **Session & OTP Secrets** | `user_sessions` & `otp_tokens` | Only `SHA-256` / `HMAC-SHA256` digests persisted—raw OTPs and session secrets are never stored in DB columns. Strictly non-sliding `24h`/`12h` expiry. |
| **Control & Test Metadata** | `controls`, `control_tests`, `findings` | Versioned status changes audited; `effectiveness_status` isolated from evidence upload actions. |
| **Submitted Evidence Versions** | `evidence_versions` table | Append-only version rows (`v1`, `v2`, ...); prior uploads and rejection comments remain permanently viewable (`EV-019`). |
| **Protected Evidence Files** | Railway Persistent Volume (`RAILWAY_VOLUME_MOUNT_PATH` / `PRIVATE_STORAGE_DIR`) | Non-guessable UUID keys (`evidence/{id}/{uuid}-{safe_name}`); traversal sanitization; MIME/extension allowlist; size limits (`413`); SHA-256 checksum; RBAC download guard logging `ATTACHMENT_ACCESS_DENIED` on `403`. |
| **Immutable Audit Trail** | `audit_logs` table | Append-only (`REVOKE UPDATE, DELETE ON audit_logs FROM app_user;` in production); surfaces timestamps in WAT / UTC, actor, role, action, target, and summary. |

---

## 3. Production Data Protection Controls

Operators deploying RemediateHQ for real compliance programs under **NDPA 2023** or **CBN Cybersecurity Guidelines** must configure:
1. Approved cloud data-residency regions for Railway PostgreSQL and mounted Railway Persistent Volumes;
2. Encrypted automated backups (`pg_dump` / PITR) with key custody separated from application secrets;
3. Documented Records of Processing Activities (RoPA), DPIA (`CTL-12`), legal-hold overrides, and scheduled archival deletion procedures outside append-only audit periods; and
4. Redacted application logs ensuring passwords, OTP codes, session cookies, and signed attachment URLs never enter plain-text stdout logs.
