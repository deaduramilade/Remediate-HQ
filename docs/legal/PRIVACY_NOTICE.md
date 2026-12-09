# RemediateHQ Privacy Notice

**Effective:** 2026-11-24  
**Version:** 1.1  
**Platform:** RemediateHQ (`GRC208 Capstone — Group 2`)  
**Tenant Scope:** Fictitious Nigerian FinTech Evaluation Organization (**PayBridge NG**)  
**Status:** Capstone Assurance & Development Baseline — Not Approved for Real PII Without Production Governance

---

## 1. Important Capstone & Evaluation Notice

This Privacy Notice governs evaluation and authorized academic/project testing of **RemediateHQ** (`deaduramilade/Remediate-HQ`). By default, RemediateHQ operates exclusively with the **fictitious PayBridge NG Nigerian FinTech dataset** (fictitious staff personas, synthetic control evidence references, and simulated CAPA records). **No real customer BVN/NIN numbers, live payment cardholder records, or production personal data should be uploaded into the development or capstone demonstration instance.**

Before operating RemediateHQ as a live enterprise service, the deploying organization must appoint a named Data Controller and Data Protection Officer (DPO) in accordance with the **Nigeria Data Protection Act (NDPA 2023)** and applicable regional privacy laws, and update contact details in this notice.

---

## 2. Categories of Information Handled

When users authenticate and interact with the compliance workspace, RemediateHQ processes:

- **Identity, Account Preferences & Role Metadata:** Corporate email address, editable display name (`full_name` via `/settings`), assigned RBAC tier (`CONTROL_OWNER`, `EVIDENCE_REVIEWER`, `READ_ONLY_AUDITOR`, `ADMIN`, `SUPER_ADMIN`), control domain specialty, user audio/email/banner preferences, and authentication provider (`EMAIL_OTP`, `GOOGLE`, `MICROSOFT`).
- **Session, Telemetry & Edge Verification Artifacts:** Cryptographically hashed 6-digit Email OTP digests (`SHA-256` with server pepper), opaque `rhq_session` token digests stored in `user_sessions`, Cloudflare Turnstile `verified_at` timestamps (`20m` User / `30m` Admin lock checks), device/browser summary, IP address, active portal route heartbeats, non-sliding creation/expiration timestamps (`24h` User / `12h` Admin), and — strictly for `ADMIN`/`SUPER_ADMIN` own profiles — cumulative active worked duration and attendance logs.
- **Compliance & Evidence Records:** Security control definitions mapped to NIST CSF 2.0 (`ID`, `PR`, `DE`, `RS`, `GV`), evidence requests, assessment periods, written evidence notes, sanitized file attachments in private storage, validated `https://` external reference links, reviewer rejection comments, independent test procedures, and CAPA remediation proof.
- **Notifications & Immutable Audit Trails:** Transactional email delivery logs (`AUTH_SIGN_UP_EMAIL_DISPATCHED`, `AUTH_SIGN_IN_EMAIL_DISPATCHED`, `NEW_CASE_ASSIGNED`, `TASK_DESIGNATED_TO_OWNER`, `EVIDENCE_REJECTED`, `FINDING_REOPENED`, `CASE_COMPLETED_WITH_SOLUTION`) and append-only `audit_logs` capturing actor attribution, action type (including `ATTACHMENT_ACCESS_DENIED`), target entity IDs, and WAT timestamps.

---

## 3. Purposes & Lawful Basis for Processing

Information processed by RemediateHQ is used strictly to:
1. Authenticate personnel using Cloudflare Turnstile bot protection, passwordless Email OTP, or institutional Google/Microsoft OAuth 2.0 (PKCE);
2. Enforce role-based authorization and mandatory Segregation of Duties (preventing Control Owners from approving their own evidence or closing their own findings);
3. Route compliance tasks to qualified domain owners and dispatch lifecycle notifications;
4. Maintain immutable evidence version stacks (`v1`, `v2`, ...) and append-only audit logs for internal assurance and regulatory examination readiness; and
5. Detect and log unauthorized access attempts to protected evidence attachments (`403 Forbidden` + `ATTACHMENT_ACCESS_DENIED`).

RemediateHQ does **not** sell user data, display third-party advertisements, or feed evidence artifacts into external model training pipelines.

---

## 4. Storage, Retention & Security Safeguards

- **Minimal Profile Footprint & Zero Tracking SDKs:** Only work email, editable display name, RBAC role, domain specialty, preference flags, session/telemetry metadata, and GRC artifacts are stored; RemediateHQ makes zero calls to advertising brokers, third-party analytics SDKs, or external consumer trackers. Private admin work-time hours are never visible to other accounts.
- **Cryptographic Credential Minimization:** Passwordless Email OTP codes are salted with `OTP_PEPPER_SECRET` via `HMAC-SHA256` and invalidated after single use; `POST /api/auth/otp/request` returns masked email strings (`ad***r@paybridge.ng`); and `rhq_session` cookies hold opaque SHA-256-indexed identifiers.
- **Private Attachment Isolation:** Uploaded evidence attachments are sanitized against path traversal, validated for safe extensions/MIME types and size limits, and stored outside public web roots on a mounted **Railway Persistent Volume** (`PRIVATE_STORAGE_DIR=/app/storage/private`, with optional S3-compatible bucket support) accessible only via RBAC-verified download endpoints and short-lived signed URLs (`SIGNED_URL_TTL_SECONDS`).
- **Immutable History:** Prior evidence versions, rejection reasons, and `audit_logs` rows are retained monotonically to preserve audit integrity. Production operators must establish formal NDPA retention schedules and legal-hold rules in [DATA_GOVERNANCE.md](../security-and-compliance/DATA_GOVERNANCE.md) and follow [BREACH_AND_DSAR_POLICY.md](./BREACH_AND_DSAR_POLICY.md) & [SUBPROCESSORS_AND_DPA.md](./SUBPROCESSORS_AND_DPA.md).
- **Human Accountability:** Control effectiveness (`Effective` vs. `Ineffective`) is determined exclusively by authorized independent human reviewers executing documented tests—never automatically inferred from file uploads.

---

## 5. Individual Rights, Breach Reporting & Inquiries

Under the NDPA 2023 (or equivalent applicable frameworks), authorized individuals in a live deployment retain rights of access, rectification of inaccurate profile records (display names can be edited directly under `/settings`, while immutable audit logs preserve historical integrity via pseudonymization as defined in [BREACH_AND_DSAR_POLICY.md](./BREACH_AND_DSAR_POLICY.md)), restriction, objection, and supervisory complaint via the Nigeria Data Protection Commission (NDPC).

- **Capstone Evaluation Inquiries:** Directed to the Group 2 project maintainers and Course Sponsor listed in [charter.md](../../charter.md) or [README.md](../../README.md).
- **Production Deployment Contact (Required Before Go-Live):** Deploying organizations must replace `privacy@<your-production-domain>` and appoint a named Data Protection Officer (DPO) before processing real personal data.
