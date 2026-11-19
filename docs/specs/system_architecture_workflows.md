# System Architecture & Workflows — AssureFin GRC

## 1. Platform Overview & Objective
**AssureFin GRC** is a centralized Control Evidence and Compliance Assurance Platform built for a fictitious Nigerian FinTech organization (**PayBridge NG**). It connects security controls, responsible owners, multi-modal evidence intake, reviewer decisions, independent control effectiveness testing, corrective actions (CAPA), reporting, and immutable audit trails.

### Core Compliance Invariants (Non-Negotiable)
1. **Decoupled Evidence vs. Effectiveness:** Uploading or accepting supporting evidence **must never** automatically mark a control as `Effective`. Controls maintain two separate states: `evidence_status` and `effectiveness_status` (`Not Assessed`, `Effective`, `Ineffective`).
2. **Segregation of Duties (SoD):** A Control Owner **must never** approve/reject their own evidence or verify closure of their own corrective actions (`current_user.id !== owner_id`), even if they hold an Admin or Super-Admin role.
3. **Immutable Version Retention:** Replacing rejected or expired evidence must **never** overwrite prior submissions. All previous versions (`v1`, `v2`, ...) and reviewer rejection comments remain permanently viewable.
4. **No Certification Claims:** Dashboards and exported reports must display a clear notice that the platform supports compliance assurance and audit readiness, and does not automatically certify an organization.

---

## 2. Recommended Tech Stack (Frontend + Backend + Edge)
* **Edge & Bot Protection:** Cloudflare Proxy + WAF + Cloudflare Turnstile on authentication and OTP endpoints.
* **Frontend:** Next.js (App Router) + TypeScript + Tailwind CSS + shadcn/ui + Zod + TanStack Query.
* **Backend API:** Python (FastAPI + Pydantic + SQLAlchemy) OR Node.js (NestJS + Prisma) with auto-generated OpenAPI spec.
* **Database:** PostgreSQL (relational integrity + append-only `audit_logs` table).
* **Cache / OTP Store:** Redis (or PostgreSQL `otp_tokens` table) with strict TTLs for 6-digit email OTPs and session expiration tracking.
* **File Storage:** Private S3-compatible object storage (Cloudflare R2 / AWS S3 / Supabase Private Bucket) served strictly via permission-checked signed URLs.
* **Transactional Email:** Resend / Postmark / AWS SES for OTP delivery and automated workflow notifications.

---

## 3. Role Hierarchy & Session Retention Rules

| Role Tier | Scope & Privileges | Max Session Lifetime |
| :--- | :--- | :--- |
| **Consumer / Standard User** (`CONTROL_OWNER`, `EVIDENCE_REVIEWER`, `READ_ONLY_AUDITOR`) | Operates within assigned GRC role. Owners submit evidence/CAPA proof; Reviewers request/review evidence, run tests, verify/reopen findings; Auditors have read-only access across records and audit trails. | **24 Hours Max** (`created_at + 24h`) |
| **Admin** (`ADMIN`) | Full GRC oversight, override auto-assigned tasks, create/edit controls, invite/manage standard users, view full audit logs. Still blocked by SoD from approving own controls. | **12 Hours Strict** (`created_at + 12h`) |
| **Super-Admin** (`SUPER_ADMIN`) | Dedicated Super-Admin console: promote/revoke Admins, manage global RBAC policies, configure Cloudflare/SSO/OTP settings, force-terminate active user sessions, view/export global audit logs. | **12 Hours Strict** (`created_at + 12h`) |

---

## 4. Intelligent Task Auto-Assignment Algorithm
When a new case, evidence request, or control issue is submitted:
1. **Domain & NIST Tag Classification:** Match the control/case category (`Access Management`, `Asset Management`, `Backups`, `Incident Handling`, `Governance`) and NIST CSF 2.0 code (`PR.AA`, `PR.DS`, `ID.AM`, `RS.MA`, `GV.SC`, etc.) against the `owner_competency_matrix` table.
2. **Load Balancing Tie-Breaker:** Among eligible owners mapped to that domain, select the owner with the fewest currently open/overdue tasks (`status IN ('Requested', 'Rejected', 'Open', 'Reopened')`).
3. **Admin Override:** Admins and Super-Admins can reassign any task manually; overrides are logged to `audit_logs`.

---

## 5. Automated Email & In-App Notification Matrix

| Trigger Event | Recipients | Delivery & Payload |
| :--- | :--- | :--- |
| **1. New Case / Issue Received & Assigned** | **All Admins & Super-Admins** | Immediate email alert with Case ID, Title, Submitted By, Auto-Assigned Owner, Severity, and direct link to Admin Triage. |
| **2. Task Designated to Owner** | **Designated Responsible Owner** | Immediate email + **pinned "Newest Assigned Task & Deadline" card** at the top of the User Dashboard showing task title, control ID, and deadline countdown. |
| **3. Evidence Rejected or Finding Reopened** | **Responsible Owner** | Immediate email containing the Reviewer's mandatory reason, retained version number, and remediation deadline. |
| **4. Case Treated & Completed** | **Original Submitter / Uploader** | Automated completion email confirming the case is closed, including the **verified solution / corrective action summary** and test outcome. |

---

## 6. End-to-End Workflows (GRC208 Demo Flows)
1. **Control Creation:** Admin/Compliance Manager creates a control, assigns an owner, maps NIST CSF 2.0 outcome + rationale.
2. **Multi-Modal Intake & Evidence Request:** User/Reviewer submits a case or requests evidence (description, assessment period, deadline). Owner submits via structured entry, file attachment, and/or validated `https://` link.
3. **Review & Version Preservation:** Reviewer inspects artifact. If rejected, a written reason is required. Owner uploads replacement `v2` while `v1` and rejection comments stay visible in the timeline.
4. **Dedicated Control Testing (`/testing`):** Separate page from evidence review. Reviewer logs `test_procedure`, `sample_examined`, `expected_result`, `actual_result`, and `conclusion` (`Effective` or `Ineffective`).
5. **Findings & CAPA (`/findings`):** Failed tests raise findings with severity, recommendations/corrective action, and deadline. Owner uploads remediation proof. Reviewer either **Verifies & Closes** (triggering automated completion email with solution to original submitter) or **Reopens** with a reason if inadequate.
6. **Reporting & Exports (`/reports`):** Generates Evidence Index and Assurance Report (CSV/PDF) directly from live DB aggregations so exported counts match dashboard totals 100%.