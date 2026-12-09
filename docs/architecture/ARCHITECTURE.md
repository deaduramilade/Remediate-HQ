# System Architecture & Workflows — RemediateHQ

> **Category:** Architecture & Design · **Repository:** `https://github.com/deaduramilade/Remediate-HQ`  
> **Scope:** GRC208 Capstone (Group 2) — Fictitious Nigerian FinTech Domain (**PayBridge NG**) mapped to **NIST CSF 2.0**

## 1. Platform Overview & Objective

**RemediateHQ** is a centralized Control Evidence and Compliance Assurance Platform designed for **PayBridge NG** to replace fragmented compliance spreadsheets, shared drives, and email chains. It unifies security controls, accountable owners, multi-modal evidence intake, independent review decisions, dedicated operating effectiveness testing, corrective actions (CAPA), filter-exact reporting, and append-only audit logs inside a server-enforced RBAC boundary.

### Core Compliance Invariants (Non-Negotiable)
1. **Decoupled Evidence vs. Effectiveness:** Uploading or accepting supporting evidence **never** automatically marks a control as `Effective`. Controls maintain independent `evidence_status` and `effectiveness_status` (`Not Assessed`, `Effective`, `Ineffective`). For example, `CTL-02` holds `Accepted` evidence while remaining `Not Assessed` until an independent reviewer records a test on `/testing`.
2. **Server-Side Segregation of Duties (SoD):** A Control Owner **never** approves/rejects their own evidence or verifies/reopens closure of their own findings (`current_user.id !== owner_id -> 403 Forbidden`), even when holding `ADMIN` or `SUPER_ADMIN` privileges.
3. **Immutable Version Retention:** Replacing rejected or expired evidence appends `v(n+1)` without deleting or mutating prior versions (`v1`, `v2`, ...) or mandatory reviewer rejection comments (`EV-019` baseline).
4. **No Certification Claims:** Dashboards and CSV/PDF reports display the GRC208 non-certification notice confirming that RemediateHQ supports assurance and audit readiness rather than automatic regulatory certification.

---

## 2. Tech Stack & Runtime Layers

* **Edge & Bot Defense:** Cloudflare Proxy + WAF + Cloudflare Turnstile gate on `/login` validated server-side before Email OTP dispatch or OAuth redirects.
* **Frontend:** Next.js `15.5.29` (App Router, TypeScript, Tailwind CSS) defaulting to Dark Command-Center (`#070B14` / `#0F172A`) with a header Dark/Light Enterprise toggle (`#FAFAFA` / `#FFFFFF`), strict `0.2cm` full-width `.rhq-container` margins (`padding-inline: 0.2cm; max-width: none`), PinUI `TaskCard`/`OtpInput`/native `PresenceCards`, and offline Web Audio cues (`sound-cues.ts`).
* **Backend API:** Python FastAPI + Pydantic v2 + SQLAlchemy 2.0 ORM (`backend/app/main.py`, routers under `/api/auth` and `/api/grc`, compatibility alias under `/auth`).
* **Database:** PostgreSQL relational schema ([schema.sql](../../backend/app/db/schema.sql)) with 9 core tables (`users`, `user_sessions`, `otp_tokens`, `controls`, `evidence_items`, `evidence_versions`, `control_tests`, `findings`, `audit_logs`), additive idempotent user-preference & session-telemetry columns (`sound_enabled`, `verified_at`, `last_seen_at`, `worked_seconds`), and idempotent seeder ([seed.py](../../backend/app/db/seed.py)).
* **Private Object Storage:** Environment-driven private storage layer ([storage_service.py](../../backend/app/services/storage_service.py)) supporting Backblaze B2 / S3 config or a fail-closed private local directory (`PRIVATE_STORAGE_DIR=storage/private`), filename sanitization, MIME/extension allowlists, size bounds, SHA-256 checksums, and RBAC-authorized binary downloads.
* **Transactional Email:** Resend API or SMTP (`EMAIL_PROVIDER`, `RESEND_API_KEY`, `SMTP_*`) sending welcome/login security emails (`dispatch_auth_activity_email`) and GRC lifecycle alerts with non-secret `queued_sandbox` logging in local development when live keys are unset.

---

## 3. Role Hierarchy, Non-Sliding Sessions & Turnstile Check Policy

| Role Tier | Scope & Privileges | Turnstile Check & Max Session Lifetime |
| :--- | :--- | :--- |
| **Standard User** (`CONTROL_OWNER`, `EVIDENCE_REVIEWER`, `READ_ONLY_AUDITOR`) | Self-service `/settings` (display name, audio/email preferences, personal login session tracker), plus domain/SoD workflow access: `CONTROL_OWNER` submits intake/evidence and CAPA proof; `EVIDENCE_REVIEWER` requests/reviews evidence, executes `/testing`, and verifies/reopens CAPAs; `READ_ONLY_AUDITOR` inspects all records, exports, and audit trails read-only. | **20m Turnstile Check** (`423` -> `/api/auth/session/resume`) · **24 Hours Max** (`created_at + 24h`, non-sliding) |
| **Admin** (`ADMIN`) | All Standard privileges plus `/admin` triage, owner overrides, control metadata editing, standard user provisioning, live Admin/Super-Admin **Online Presence Badges**, native PinUI **PresenceCards**, compact corner Admin Login/Logout Banner, Work & Deadline Calendar, and profile-only **Work-Time Tracker & Attendance Log** in `/settings` (strictly private to own profile). Still bound by SoD (`403`) on self-owned controls. | **30m Turnstile Check** (`423` -> `/api/auth/session/resume`) · **12 Hours Strict** (`created_at + 12h`, non-sliding) |
| **Super-Admin** (`SUPER_ADMIN`) | Dedicated `/super-admin` governance console (promote/demote any role revoking prior sessions, active session kill-switch, Turnstile/OTP/OAuth/cookie posture) + live Admin/Super-Admin presence badges, PinUI `PresenceCards`, Work & Deadline Calendar, corner presence banner, and profile-only Work-Time & Attendance tracking. | **30m Turnstile Check** (`423` -> `/api/auth/session/resume`) · **12 Hours Strict** (`created_at + 12h`, non-sliding) |

---

## 4. Intelligent Task Auto-Assignment & Notifications

### Auto-Assignment (`_auto_assign_owner_locked`)
1. **Domain Match:** Matches the control's domain (`Access Management`, `Asset Management`, `Backups`, `Incident Handling`, `Governance`) against active `CONTROL_OWNER` accounts matching `domain_specialty`.
2. **Workload Tie-Breaker:** Selects the matching owner with the lowest active workload (`evidence_items` in `Requested`/`Rejected`/`Expired` + `findings` in `Open`/`Reopened`), breaking ties deterministically.
3. **Admin Override:** Admins/Super-Admins can override ownership via `/admin` (`PATCH /api/grc/intake/{evidence_id}/assign`); overrides log `ADMIN_OWNER_OVERRIDE` and update notifications.

### Automated Notification Matrix & Presence Alerts
| Trigger Type | Recipients | Purpose & Delivery |
| :--- | :--- | :--- |
| `AUTH_SIGN_UP_EMAIL_DISPATCHED` / `AUTH_SIGN_IN_EMAIL_DISPATCHED` | **Signing-In / Provisioned User** | Welcome email on first sign-up; login alert email (provider, device, IP, WAT timestamp) on OTP verify or OAuth callback (respects `email_login_alerts`). |
| `NEW_CASE_ASSIGNED` | **All `ADMIN` & `SUPER_ADMIN` accounts** | Immediate email + dashboard log alert when new intake, failed-test CAPA, or finding arrives. |
| `TASK_DESIGNATED_TO_OWNER` | **Designated Owner** (`owner_id`) | Immediate email + pinned **"Newest Assigned Task & Deadline"** card on `/dashboard`. |
| `EVIDENCE_REJECTED` | **Responsible Owner** | Mandatory rejection reason + version preservation notice (`EV-019` workflow). |
| `FINDING_REOPENED` | **Responsible Owner** | Mandatory `reopen_reason` + overdue CAPA warning (`FND-04` workflow). |
| `CASE_COMPLETED_WITH_SOLUTION` | **Original Submitter (`raised_by`)** | Automated closure email containing the verifier identity and verified corrective solution. |
| **Admin Presence Corner Banner** | **Signed-In `ADMIN` & `SUPER_ADMIN` users** | Compact non-blocking corner toast (`AdminPresenceCornerBanner`) showing when peer admins sign in or out of work (respects `admin_presence_banners`). |
