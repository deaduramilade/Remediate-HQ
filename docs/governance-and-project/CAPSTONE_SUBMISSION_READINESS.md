# GRC208 Capstone Submission Readiness & Defense Runbook (`RemediateHQ`)

> **Category:** Governance & Project · **Cohort:** GRC208 Capstone (Group 2) · **Synthetic Domain:** PayBridge NG (`NIST CSF 2.0`)  
> **Authoritative Deadline:** **December 15, 2026 at 11:59 PM WAT**  
> **Presentation Audience:** Course Supervisor (`Aminu Idris`) & Office of the Commandant (Microsoft Teams)  
> **Repository:** `https://github.com/deaduramilade/Remediate-HQ`

---

## 1. Executive Abstract (200–300 Words)

<!-- ABSTRACT_START -->
Financial technology institutions operating under strict regulatory oversight cannot rely on disconnected spreadsheets, shared folders, and email threads to prove security control readiness. When compliance artifacts are managed manually, organizations face expiring documentation, overwritten review feedback, unclear task ownership, and a dangerous conflation between uploading evidence and verifying whether controls actually operate effectively. **RemediateHQ** addresses these gaps for **GRC208 Capstone (Group 2)** using a realistic, strictly fictitious Nigerian FinTech domain dataset (**PayBridge NG**) mapped to **NIST Cybersecurity Framework (CSF) 2.0** outcomes.

Built with a decoupled **Next.js** frontend and **FastAPI / PostgreSQL** backend, RemediateHQ enforces closed-loop assurance across control registries, multi-modal evidence intake, independent effectiveness testing, corrective action (CAPA) tracking, live-parity reporting, and append-only audit logging. Crucially, the platform enforces five structural invariants: accepted evidence never automatically marks a control *Effective*; server-side Segregation of Duties (`403 Forbidden`) blocks owners from approving their own evidence, testing their own controls, or closing their own findings; prior evidence versions (`v1`, `v2`) and rejection comments remain permanently intact; protected attachments require RBAC authorization (`403` + `ATTACHMENT_ACCESS_DENIED` audit events); and automated email triggers alert Admins, designated owners, and original case submitters. Access is hardened behind **Cloudflare Turnstile**, first-party **FIDO2/WebAuthn Passkeys** (replacing third-party Google/Microsoft SSO to eliminate external IdP supply-chain blast radius and phishing risk) with mandatory post-signup device binding, multi-device management, rate-limited passwordless **Email OTP** for new-device/forgotten-device recovery, and strict non-sliding **24-hour user / 12-hour Admin** sessions. RemediateHQ supports structured compliance assurance and audit readiness and does not automatically certify any organization.
<!-- ABSTRACT_END -->

---

## 2. PDF Project Report Contents Checklist

Compile the final GRC208 PDF report in the following section order, citing verified codebase artifacts directly:

| Section | Required Content | Canonical Repo Source(s) | Status |
| :--- | :--- | :--- | :--- |
| **1. Title Page & Abstract** | Project title, Group 2 roster, Supervisor (`Aminu Idris`), Dec 15, 2026 submission date, and verbatim 200–300 word abstract above | `charter.md`, Section 1 above | Drafted |
| **2. Problem Statement & Objectives** | Audit gaps in FinTech compliance (expired proof, lost rejection history, conflated evidence/effectiveness, weak SoD) and objectives | `charter.md`, `docs/architecture/ARCHITECTURE.md` | Verified |
| **3. System Architecture & Stack** | Next.js 15 App Router, FastAPI + SQLAlchemy 2.0 + PostgreSQL (9 tables), Private Backblaze B2 / S3 / Volume Storage, Cloudflare Turnstile, Resend/SMTP | `docs/architecture/DESIGN_AND_STRUCTURE.md`, `docs/architecture/PERSISTENCE.md`, `backend/app/db/schema.sql` | Verified |
| **4. NIST CSF 2.0 Mapping (`PayBridge NG`)** | All `15` controls across `Access Management`, `Asset Management`, `Backups`, `Incident Handling`, and `Governance` with CBN/NDPA context | `docs/security-and-compliance/POLICY_PACKS.md`, `backend/app/services/grc_service.py` | Verified |
| **5. Security, Auth & Session Governance** | Turnstile gating, first-party FIDO2/WebAuthn Passkeys (replacing third-party Google/Microsoft SSO to eliminate external IdP supply-chain & phishing risk), mandatory post-signup passkey binding, multi-device revocation, PEPPERED Email OTP (`5/15m` limit, `3`-strike lockout) for new-device/recovery login (`PASSKEY_ENROLLED`, `PASSKEY_REVOKED`, `OTP_DEVICE_RECOVERY_LOGIN`), `20m`/`30m` Turnstile lock within `24h`/`12h` strict TTLs, self-service `/settings`, SoD `403`, attachment authorization | `docs/security-and-compliance/SECURITY_AND_AUTH.md`, `docs/security-and-compliance/THREAT_MODEL.md`, `backend/app/services/passkey_service.py`, `backend/app/services/session_service.py` | Verified |
| **6. Closed-Loop GRC Workflows & Seed Evidence** | Multi-modal intake, auto-assignment, `EV-014` expired, `EV-019` `v1`/`v2` retention, `CTL-02` decoupled posture, `FND-04` overdue/reopened CAPA, email triggers | `backend/app/db/seed.py`, `backend/app/services/grc_service.py` | Verified |
| **7. Verification & Parity Evidence** | Automated test results (`verify_session_ttl_clamp.py`, `verify_session_turnstile_lock.py`, `verify_account_presence_worktime.py`, `seed --validate-only`, `py_compile`, `tsc`, `next build` `18/18`) | `docs/operations-and-engineering/TESTING.md` | Verified |
| **8. Team Contributions & Disclaimer** | Honest Group 2 accountability record, non-certification assurance notice, and post-capstone roadmap | `docs/governance-and-project/GOVERNANCE.md`, `docs/legal/` | Verified |

---

## 3. 8–12 Minute Live Walkthrough Script (10 Mandatory Scenarios)

Total target runtime: **10 minutes** (`08:00–12:00` range), keeping transitions crisp across a live browser (`http://localhost:3000` or deployed URL) and terminal:

| Window | Scenario | Route / Tool | Accounts & Exact Demonstration Actions | Expected Invariant / Output Shown |
| :--- | :--- | :--- | :--- | :--- |
| **00:00–01:00** | **1. Landing & Passkey-First Edge Auth** | `/`, `/login`, `/settings` | Show Dual-Theme **RHQ** switcher (Dark Command-Center ↔ Light Enterprise), Cloudflare Turnstile gate, primary **Passkey (FIDO2)** tab, and **Email OTP (New Device / Recovery)** tab; demonstrate new-user mandatory post-signup passkey enrollment redirect to `/settings`, multi-device passkey binding/revocation, and forgotten-device temporary single-session recovery choice. | Turnstile gates Passkey & OTP; phishing-resistant FIDO2 eliminates external IdP blast radius; `PASSKEY_ENROLLED`, `PASSKEY_REVOKED`, and `OTP_DEVICE_RECOVERY_LOGIN` audited + emailed. |
| **01:00–02:00** | **2. Non-Sliding Sessions (`24h`/`12h`) & Turnstile Lock (`20m`/`30m`)** | `/login`, `/settings`, `/dashboard` | Sign in as `adaeze.okafor@paybridge.ng` (Control Owner) hearing Web Audio cue & showing `20m Check` / `24h cap`; edit display name & inspect `/settings` session tracker; sign in as `dolapo.johnson@paybridge.ng` or `samuel.okunribido@paybridge.ng` (`SUPER_ADMIN`) showing `30m Check` / `12h cap` & private work-time card. | `HttpOnly; SameSite=Lax` non-sliding cookies, `423` Turnstile lock/resume, and owner-only session tracker enforced. |
| **02:00–03:00** | **3. Pinned Task & Dashboard Filters** | `/dashboard` | Inspect the pinned **"Newest Assigned Task & Deadline"** `TaskCard`, KPI cards (`15` controls, `25` evidence items, `8` findings), Owner/Period/Status filters, Priority Action Queue, and non-certification notice. | Dashboard reflects live filtered records with explicit assurance disclaimer. |
| **03:00–04:15** | **4. Multi-Modal Intake & Triggers 1 & 2** | `/evidence`, `/dashboard` | As `tunde.bakare@paybridge.ng` (Reviewer), submit multi-modal intake (entry notes + attachment filename + `https://` link); verify `javascript:` links reject (`400`); observe workload auto-assignment and notification matrix logs. | `NEW_CASE_ASSIGNED` sent to all Admins/Super-Admins; `TASK_DESIGNATED_TO_OWNER` sent to owner + surfaces as pinned newest task. |
| **04:15–05:15** | **5. Immutable Version Stack (`EV-019`)** | `/evidence` | Open `EV-019` drawer: inspect `v1` (`Rejected`) + preserved reviewer comment beneath `v2` (`Submitted`); submit a replacement version as its owner. | Prior versions and rejection comments stay permanently visible (`v1` -> `v2` -> `v3`). |
| **05:15–06:00** | **6. Expired Evidence Flagging (`EV-014`)** | `/evidence`, `/dashboard` | Filter for `Expired` evidence and inspect `EV-014` (`expiry_date = 2026-10-15`, flagged `Expired`) and its reflection in dashboard KPIs. | Expired proof is clearly surfaced and excluded from current compliance comfort. |
| **06:00–06:45** | **7. Decoupled Assurance (`CTL-02`)** | `/controls` | Open `CTL-02`: point out `Evidence Status = Accepted` while `Control Effectiveness = Not Assessed`. | Accepting evidence NEVER auto-marks a control `Effective`. |
| **06:45–07:30** | **8. Segregation of Duties (`403 Forbidden`)** | `/evidence`, `/testing`, `/findings` | Signed in as `adaeze.okafor@paybridge.ng` (Owner), show disabled SoD UI controls and trigger API `403` when attempting self-review, self-testing (`CTL-02`), or self-closing CAPA. | UI hides/disables self-approval and backend enforces `403 Forbidden`. |
| **07:30–09:00** | **9. Independent Testing → CAPA → Reopen & Closure** | `/testing`, `/findings` | Signed in as `tunde.bakare@paybridge.ng` (Reviewer), execute effectiveness test on `CTL-02`; inspect overdue/reopened `FND-04` (`Reopened` reason visible); verify & close a remediated finding. | Failed test auto-raises linked finding; finding closure emits `CASE_COMPLETED_WITH_SOLUTION` email to `raised_by` submitter with verified solution. |
| **09:00–10:30** | **10. Reporting Parity, Audit Trail & Admin Presence Consoles** | `/reports`, `/audit-log`, `/admin`, `/super-admin` | Filter `/reports`, export CSV & PDF (100% live KPI parity + disclaimer + CWE-1236 safety); inspect `/audit-log` (`ATTACHMENT_ACCESS_DENIED`); open `/admin` & `/super-admin` to show live PinUI `PresenceCards`, online presence badges, Work & Deadline Calendar, Attendance Log, and session kill-switch. | Zero metric drift between live UI and CSV/PDF; immutable audit log, live team presence, and Super-Admin session revocation verified. |

---

## 4. Presentation Slide Deck Outline (11 Slides)

1. **Slide 1 — Title & Group 2 Governance:** *RemediateHQ: Control Evidence & Compliance Assurance Platform* (`GRC208 Capstone Group 2`, `PayBridge NG`, Supervisor `Aminu Idris`).
2. **Slide 2 — Problem Context:** Audit readiness bottlenecks in Nigerian FinTech operations — fragmented evidence, hidden expiry, lost rejection history, and false assurance.
3. **Slide 3 — Architecture & Tech Stack:** Next.js 15 App Router + TypeScript, FastAPI + SQLAlchemy 2.0 + PostgreSQL (9 tables), Private Backblaze B2 / S3 / Volume Object Storage, Cloudflare Turnstile, Resend/SMTP.
4. **Slide 4 — PayBridge NG Control Scope (`NIST CSF 2.0`):** `15` controls across Access Management, Asset Management, Backups, Incident Handling, and Governance with CBN & NDPA alignment.
5. **Slide 5 — Core Invariant #1: Decoupled Assurance (`CTL-02`):** Why *Evidence Status* (`Accepted`) must remain structurally separate from *Control Effectiveness* (`Not Assessed`, `Effective`, `Ineffective`).
6. **Slide 6 — Core Invariant #2: Version Immutability & Expiry (`EV-019`, `EV-014`):** Append-only `v1..vn` retention with reviewer rejection rationale and automated expiry detection.
7. **Slide 7 — Core Invariant #3: Edge Auth, Passkeys, SoD & Strict Sessions:** Cloudflare Turnstile, why first-party FIDO2/WebAuthn Passkeys replaced Google/Microsoft SSO (zero external IdP blast radius, phishing-resistant origin binding), mandatory post-signup device binding + multi-device/Email OTP recovery, `24h` User vs. `12h` Admin strict non-sliding sessions, and `403` Segregation of Duties.
8. **Slide 8 — Automated Routing & Closed-Loop CAPA (`FND-04`):** Lowest-workload auto-assignment, Admin/Owner/Submitter email matrix triggers, and reopened/overdue CAPA tracking.
9. **Slide 9 — Reporting Parity & Protected Downloads:** Single-source `/reports` CSV/PDF generation matching live filters 100%, CWE-1236 escaping, `ATTACHMENT_ACCESS_DENIED` (`403`) logging, and non-certification notice.
10. **Slide 10 — Verification Results & Engineering Rigor:** Automated validation across auth/session hardening, 10 demo scenarios, SQLAlchemy/PostgreSQL idempotent seeding, and clean `next build`.
11. **Slide 11 — Team Contributions, Live Deployment Checklist & Roadmap:** Group 2 accountability matrix, final E-Campus artifact readiness, and future SIEM/webhook roadmap.

---

## 5. Honest Group 2 Contribution Tracking

Consistent with [GOVERNANCE.md](./GOVERNANCE.md), record each member's verified deliverables honestly on the final submission sheet:

| Group 2 Member | Accountability Track | Recorded Deliverables |
| :--- | :--- | :--- |
| **Samuel Adeoluwa Okunribido** | Frontend, UI/UX & Edge Integration | Next.js App Router portal (`/`, `/login`, `/dashboard`–`/super-admin`), Dark/Light **RHQ** theme switcher, `TurnstileGate`, segmented `OtpInput`, responsive full-width layout, Git repo setup |
| **Dolapo Olayimika Johnson** | Backend API & PostgreSQL Persistence | FastAPI `/api/auth/*` & `/api/grc/*`, SQLAlchemy 2.0 9-table ORM, `schema.sql`, idempotent `seed.py`, private attachment `storage_service.py`, session/OTP hardening |
| **Ibrahim Abdullahi** | GRC Methodology, Testing & Defense | NIST CSF 2.0 PayBridge NG dataset specification, SoD/decoupled test plans, automated backend verification execution, 8–12 min live demo walkthrough script |
| **Oluwatimilehin Esther Adeleke** | Documentation & Slide Deck | Executive abstract drafting (200–300 words), PDF project documentation assembly, architectural/compliance doc review, defense presentation slides |
| **Muhammad Ishaq** | Documentation, Slide Deck & Security Research | CBN Cybersecurity / NDPA 2023 regulatory mapping verification, threat model & legal notice review, slide deck refinement, QA dry-run support |

*(Before E-Campus upload on or before **December 15, 2026 at 11:59 PM WAT**, verify final individual sign-off from every active contributor.)*

---

## 6. E-Campus Final Pre-Submission Checklist

| Readiness Tier | Summary | Reference |
| :--- | :--- | :--- |
| **Done** | Local codebase complete (`py_compile` across `backend/app/`, `verify_session_ttl_clamp.py` `4/4`, `verify_session_turnstile_lock.py` `7/7`, `verify_account_presence_worktime.py` `10/10`, `seed --validate-only`, `tsc` + `18/18` `next build` routes passed), Passkey-first FIDO2/WebAuthn + Email OTP recovery (Google/Microsoft OAuth removed), mandatory post-signup passkey binding, activity-responsive work timer, WAT CAPA SLA countdown, PinUI (`TaskCard`, `OtpInput`, native `PresenceCards`), `/settings`, `/privacy`, `/cookies`, `/terms`, strict `0.2cm` full-width layout, and 3D brand assets integrated cleanly. | [PROJECT_STATUS.md](./PROJECT_STATUS.md) |
| **Partially Done** | External PostgreSQL seeding, Cloudflare Turnstile siteverify, live Resend/SMTP delivery (`queued_sandbox` in local dev), and Backblaze B2 / S3 storage await live `.env` credentials (`DATABASE_URL` unset locally); manual browser walkthrough pending live test pass. | [DEPLOYMENT.md](../operations-and-engineering/DEPLOYMENT.md) |
| **Next to Do** | Provision live `.env` credentials + double `seed --strict` against live PostgreSQL, staging browser/viewport smoke test, export final PDF report & 11-slide deck, record 8–12 min video, and upload before **Dec 15, 2026 (11:59 PM WAT)**. | Section 2–5 above |

- [x] **Core Application & Invariants:** All 10 mandatory demo scenarios verified across code, `seed --validate-only`, and active backend verification suites (`verify_session_ttl_clamp.py`, `verify_session_turnstile_lock.py`, `verify_account_presence_worktime.py`).
- [x] **Frontend Build & Strict `0.2cm` Full-Width Responsiveness:** `npx tsc --noEmit` and `npm run build` (`18/18` routes) pass cleanly (`exit code 0`), covering edge-to-edge mobile (`320px+`), tablet, desktop, and widescreen (`1840px+`) layouts with strict `0.2cm` left/right margins across landing, `/login`, legal pages, `/settings`, and all portal modules, plus Light/Dark themes.
- [x] **Security & Repo Hygiene:** Zero hardcoded secrets in Git; `.skills/` and `.env*` confirmed untracked/ignored; `.env.example` documents all required env vars.
- [x] **Project Hero Logo & Emblem Integrated:** Tracked 3D Hero Logo ([rhq-hero-logo-3d.jpg](../../frontend/public/brand/rhq-hero-logo-3d.jpg)), 3D Project Emblem ([rhq-project-emblem-3d.jpg](../../frontend/public/brand/rhq-project-emblem-3d.jpg)), and companion SVG vectors under `frontend/public/brand/` integrated across `/`, `/login`, and `README.md`.
- [ ] **Live Cloud Provisioning (Environment Credentials Required):** Populate live `DATABASE_URL` (PostgreSQL), `CLOUDFLARE_TURNSTILE_*`, `WEBAUTHN_RP_ID`/`WEBAUTHN_ALLOWED_ORIGINS`, `RESEND_API_KEY` / SMTP, and Backblaze B2 / S3 credentials in production `.env`, then run `PYTHONPATH=backend python -m app.db.seed --strict` twice against the live PostgreSQL database.
- [ ] **Artifact Rendering & E-Campus Upload:** Export PDF project report & 11-slide deck, record 8–12 min live demo walkthrough covering Scenarios 1–10 against the running app, confirm Group 2 member sign-offs, and submit package before **December 15, 2026 (11:59 PM WAT)**.
