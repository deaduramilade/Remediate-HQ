<div align="center">
  <img src="./frontend/public/brand/rhq-project-emblem-3d.jpg" alt="RemediateHQ 3D Project Emblem Crest" width="140" />

  <h1>RemediateHQ</h1>
  <p><strong>Control Evidence and Compliance Assurance Platform</strong></p>
  <p>
    <strong>GRC208 Capstone Project (Group 2)</strong> · Nigerian FinTech Domain (<strong>PayBridge NG</strong> — Fictitious Dataset) · Mapped to <strong>NIST CSF 2.0</strong>
  </p>

  <p>
    <strong>Live Platform:</strong> <a href="https://remediatehq.tech" target="_blank" rel="noopener noreferrer"><strong>https://remediatehq.tech</strong></a>
  </p>

  <p>
    <a href="https://remediatehq.tech" target="_blank" rel="noopener noreferrer"><img src="https://img.shields.io/badge/Live%20Platform-remediatehq.tech-10B981?style=flat-square&logo=railway&logoColor=white" alt="Live Platform: remediatehq.tech" /></a>
    <img src="https://img.shields.io/badge/Frontend-Next.js%2015-0F172A?style=flat-square&logo=nextdotjs" alt="Next.js 15" />
    <img src="https://img.shields.io/badge/Backend-FastAPI-059669?style=flat-square&logo=fastapi" alt="FastAPI" />
    <img src="https://img.shields.io/badge/Database-PostgreSQL%2015%2B-1E3A8A?style=flat-square&logo=postgresql" alt="PostgreSQL" />
    <img src="https://img.shields.io/badge/Framework-NIST%20CSF%202.0-10B981?style=flat-square" alt="NIST CSF 2.0" />
    <img src="https://img.shields.io/badge/Edge-Cloudflare%20Turnstile-F59E0B?style=flat-square&logo=cloudflare" alt="Cloudflare Turnstile" />
    <img src="https://img.shields.io/badge/Cohort-GRC208%20Group%202-334155?style=flat-square" alt="GRC208 Group 2" />
  </p>

  <p>
    <a href="#closed-loop-assurance-workflow">Workflow</a> ·
    <a href="#core-compliance--security-invariants">Invariants</a> ·
    <a href="#paybridge-ng-seed--quick-evaluation-guide">Quick Eval</a> ·
    <a href="#project-status-overview-done--partially-done--next-to-do">Project Status</a> ·
    <a href="#documentation-index-docs">Documentation</a> ·
    <a href="#project-contributors--active-participants-grc208-group-2">Participants</a>
  </p>

  <br />
  <img src="./frontend/public/brand/rhq-hero-logo-3d.jpg" alt="RemediateHQ 3D Hero Logo" width="100%" />
</div>

<br />

| Brand Asset | Path | Purpose |
| :--- | :--- | :--- |
| **3D Project Emblem Crest** | [`frontend/public/brand/rhq-project-emblem-3d.jpg`](./frontend/public/brand/rhq-project-emblem-3d.jpg) | Header crest logo, **RHQ** navigation mark, `/login` card crest, and PDF cover seal |
| **3D Hero Logo Lockup** | [`frontend/public/brand/rhq-hero-logo-3d.jpg`](./frontend/public/brand/rhq-hero-logo-3d.jpg) | Landing hero backdrop &amp; defense slide title graphic |
| **Vector Brand Kit (`.svg`)** | [`frontend/public/brand/`](./frontend/public/brand/) | Scalable `rhq-logo-vector.svg`, `rhq-hero-logo.svg`, and `rhq-project-emblem.svg` |

**RemediateHQ** is a centralized Control Evidence and Compliance Assurance Platform designed to replace fragmented spreadsheets, email chains, and shared drives with closed-loop, auditable governance across security controls, evidence requests, independent effectiveness testing, corrective actions (CAPA), live-parity reporting, and immutable audit trails.

---

## Closed-Loop Assurance Workflow

```mermaid
flowchart LR
    A["1. Detect & Intake<br>Controls & Evidence<br>Auto-assign + Admin/Owner alerts"]
    B["2. Collect Evidence<br>Immutable v1..vn stack<br>EV-019 v1 Rejected + v2 kept"]
    C["3. Independent Test<br>Testing - SoD 403 enforced<br>CTL-02 Accepted ≠ Effective"]
    D["4. Remediate CAPA<br>Findings & CAPA<br>FND-04 Overdue & Reopened"]
    E["5. Verify & Report<br>Submitter Closure Email<br>100% Parity CSV/PDF + Audit Log"]

    A --> B --> C --> D --> E
    E -.->|Continuous Assurance| A
```

---

## Core Compliance &amp; Security Invariants

1. **Decoupled Evidence vs. Effectiveness:** Uploading or accepting supporting evidence (`evidence_status`) **never** automatically marks a control as `Effective`. Controls maintain independent `evidence_status` and `effectiveness_status` (`Not Assessed`, `Effective`, `Ineffective`).
2. **Server-Side Segregation of Duties (SoD):** Control Owners (`owner_id === current_user.id`) cannot approve/reject their own evidence, test their own controls, or verify closure of their own findings (`403 Forbidden`), even when holding `ADMIN` or `SUPER_ADMIN` privileges.
3. **Immutable Evidence Version History &amp; Audit Trail:** Submitting replacement artifacts appends `v(n+1)` while permanently retaining prior versions (`v1`, `v2`, ...) and mandatory reviewer rejection comments. Security and workflow events write to an append-only audit ledger (`ATTACHMENT_ACCESS_DENIED`, `SESSION_REVOKED_KILLSWITCH`, `REPORT_EXPORTED`).
4. **Strict Non-Sliding Session Governance (Clamped to Current Role):**
   - **Standard Users** (`USER`, `CONTROL_OWNER`, `EVIDENCE_REVIEWER`, `READ_ONLY_AUDITOR`): **24 hours max** (`created_at + 24h`), with least-privilege **`USER`** assigned automatically to new public signups.
   - **Admins &amp; Super-Admins** (`ADMIN`, `SUPER_ADMIN`): **12 hours strict** (`created_at + 12h`), with automatic session revocation on role elevation and active TTL clamping (`_effective_session_expiry`) so a privileged session can never display or exceed 12h.
   - **Cloudflare Turnstile Session Lock:** every session locks after **20 minutes** (Standard Users) or **30 minutes** (Admins &amp; Super-Admins) from sign-in or its last check. Protected APIs then return `423 Locked` until the same session passes a fresh Cloudflare Turnstile challenge (`POST /api/auth/session/resume`). Resuming never extends the 24h / 12h absolute cap, and revoked or expired sessions cannot be resumed.
5. **Cloudflare Edge, Native Platform Passkeys, Recovery &amp; NDPA/GDPR Data Rights:**
   - Protected by Cloudflare Turnstile + 6-digit Passwordless Email OTP (`10m` TTL, `5/15m` rate limit, 3-strike lockout) + **native device FIDO2/WebAuthn Passkeys** (Windows Hello, Touch ID, Face ID, Android Biometrics) + 8 single-use hashed recovery codes + Dual-Control Super-Admin Break-Glass + Role-Tampering Compromise Lockdown.
   - Enforces a **Mandatory Signed Data Use &amp; Privacy Agreement (`v1.0`)**, **Super-Admin &amp; DPO Approved DSAR Data Exports** (7-day release window with automated daily collection reminders + read-only Admin DSAR queue), and **Verified Personal Data / Pseudonymized Account Deletion** preserving immutable GRC audit logs. Zero hardcoded secrets—all configuration loads via environment variables.

---

## PayBridge NG Seed &amp; Quick Evaluation Guide

The synthetic **PayBridge NG** seed populates **15 NIST CSF 2.0 controls**, **25 evidence items** (`22` initial version records), **11 control tests**, **8 CAPA findings**, and **9 directory users**, including mandatory defense edge cases:

| Record ID | Invariant / Edge Case Demonstrated | Module Route |
| :--- | :--- | :--- |
| **`CTL-02`** | `Evidence Status = Accepted` while `Control Effectiveness = Not Assessed` | `/controls`, `/testing` |
| **`EV-014`** | Expired evidence (`expiry_date < today`, status `Expired`) | `/evidence`, `/dashboard` |
| **`EV-019`** | Rejected `v1` with reviewer rationale permanently retained beneath `v2` | `/evidence` |
| **`FND-04`** | Overdue &amp; `Reopened` CAPA finding with mandatory `reopen_reason` | `/findings`, `/dashboard` |

<details>
<summary><strong>Quick Evaluation Personas &amp; Local Sign-In Steps (Click to Expand)</strong></summary>

1. Open `http://localhost:3000/login`.
2. Select a **Quick-Fill PayBridge NG Persona** (or enter an email manually):
   - **Control Owner (`20m lock · 24h Max`):** `adaeze.okafor@paybridge.ng` (Adaeze Okafor)
   - **Evidence Reviewer (`20m lock · 24h Max`):** `tunde.bakare@paybridge.ng` (Tunde Bakare)
   - **Read-Only Auditor (`20m lock · 24h Max`):** `kemi.folarin@paybridge.ng` (Kemi Folarin)
   - **Super-Admin (`30m lock · 12h Strict`):** `dolapo.johnson@paybridge.ng` (Dolapo Olayimika Johnson)
   - **Super-Admin (`30m lock · 12h Strict`):** `samuel.okunribido@paybridge.ng` (Samuel Okunribido)
3. Click **Verify Dev** in the Cloudflare Turnstile development sandbox, click **Send 6-Digit Email OTP (10m TTL)**, and click **Fill Code** on the Dev Sandbox OTP banner.

</details>

---

## Project Status Overview (Done · Partially Done · Next to Do)

Full milestone details and pre-defense checklists live in [PROJECT_STATUS.md](./docs/governance-and-project/PROJECT_STATUS.md) and [CAPSTONE_SUBMISSION_READINESS.md](./docs/governance-and-project/CAPSTONE_SUBMISSION_READINESS.md).

| Stage | Current Summary | Verification / Target |
| :--- | :--- | :--- |
| **Done (Live on [`remediatehq.tech`](https://remediatehq.tech))** | Full production Next.js 15 + FastAPI + PostgreSQL platform deployed on Railway at **[`https://remediatehq.tech`](https://remediatehq.tech)** with valid SSL/HSTS, verified Resend email (`no-reply@remediatehq.tech`), Cloudflare Turnstile + Email OTP + **native platform FIDO2/WebAuthn Passkeys**, 8 hashed recovery codes + Dual-Control Break-Glass + Compromise Lockdown, least-privilege **`USER`** self-signup role, `/cases` multi-modal submission portal + tailored `USER` dashboard, **Live Case &amp; Deadline Flashcards**, anti-spam `/messages` (searchable name/email picker, unread badge, unified `@paybridge.ng` alias email relay, case-to-`/messages` alerts), **Admin Command Room** (live chat, pinned notes, automated per-person work progress tracker), **Mandatory Signed Data Use &amp; Privacy Agreement (`v1.0`)**, **7-day DSAR Export with daily reminders + Super-Admin/DPO approval &amp; read-only Admin queue**, verified personal data &amp; pseudonymized account deletion, all GRC modules (`CTL-02`, `EV-014`, `EV-019`, `FND-04`), and live-parity CSV/PDF reports. | Full `app.main` import, `6/6` backend regression suites (`37/37` checks: privacy/DSAR/DPO `6/6`, alias/admin-room `5/5`, recovery/lockdown `5/5`, TTL clamp `4/4`, Turnstile lock `7/7`, account/passkey/work-time `10/10`), `tsc --noEmit` (`0` errors), and `20/20` `next build` routes passing on `main` |
| **Optional Production Hardening** | Private attachment storage runs on **Railway Persistent Volume (`/app/storage/private`)** with SHA-256 integrity verification &amp; `403` RBAC isolation (optional S3-compatible bucket support also available via env vars); running `REVOKE UPDATE, DELETE ON audit_logs` on a dedicated app DB role completes database-level append-only enforcement. | Optional DB role hardening |
| **Next to Do** | Run final desktop/mobile walkthrough QA across Scenarios 1–10 on `https://remediatehq.tech`, compile the final GRC208 PDF report &amp; 10–12 slide defense deck, record the 8–12 min live walkthrough video, and upload to E-Campus. | **December 15, 2026 (11:59 PM WAT)** E-Campus submission |

---

## Repository Structure

```text
REMEDIATE-HQ/
├── frontend/                  # Next.js 15 App Router + TypeScript + Tailwind CSS UI
├── backend/
│   ├── app/                   # Python FastAPI + Pydantic + SQLAlchemy ORM, services & DDL
│   └── tests/                 # Repo-tracked regression tests (TTL clamp, Turnstile lock, settings/presence/work-time)
├── docs/                      # Architecture, Security, Governance, Operations & Legal specs
├── storage/                   # Local private attachment directory (Git-ignored via storage/private/)
├── charter.md                 # Project Charter (Authoritative Scope & Governance)
├── GEMINI.md                  # Engineering & Security Guardrails
├── LICENSE                    # MIT License & Warranty / Liability Terms
├── .env.example               # Safe non-secret environment template
├── .gitignore                 # Hardened ignore rules (.skills/, .env*, secrets, DBs, artifacts)
└── README.md                  # Single authoritative repository README
```

---

## Local Setup &amp; Verification

### 1. Configure Environment Variables
Copy the safe template to local environment files (never commit `.env` or `.env.local` files):

```bash
cp .env.example .env
cp .env.example frontend/.env.local
```

Populate `.env` and `frontend/.env.local` with your PostgreSQL DSN, Cloudflare Turnstile keys, Email provider credentials (`RESEND_API_KEY` or SMTP), and `PRIVATE_STORAGE_DIR` (Railway Persistent Volume `/app/storage/private`) settings.

### 2. Frontend Setup &amp; Build (`frontend/`)
Requires **Node.js 20+** and **npm**:

```bash
cd frontend
npm install
npm run dev        # Runs on http://localhost:3000
npx tsc --noEmit   # TypeScript verification
npm run build      # Production build (18 static/app routes)
```

### 3. Backend Setup, Seeding &amp; Verification (`backend/`)
Requires **Python 3.12+** and **PostgreSQL 15+** (for live DB mode):

```bash
cd backend
python -m venv .venv
# Windows PowerShell: .venv\Scripts\Activate.ps1
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

From the repository root, run zero-DB validation, regression checks, and idempotent live PostgreSQL seeding:

```bash
PYTHONPATH=backend python -m app.db.seed --validate-only
PYTHONPATH=backend python backend/tests/verify_session_ttl_clamp.py
PYTHONPATH=backend python backend/tests/verify_session_turnstile_lock.py
PYTHONPATH=backend python backend/tests/verify_account_presence_worktime.py
PYTHONPATH=backend python -m app.db.seed --strict   # Run twice on live PostgreSQL (0 duplicates on 2nd run)
```

---

## Documentation Index (`docs/`)

| Category | Key Documents |
| :--- | :--- |
| **Architecture &amp; Design** | [ARCHITECTURE.md](./docs/architecture/ARCHITECTURE.md) · [DESIGN_AND_STRUCTURE.md](./docs/architecture/DESIGN_AND_STRUCTURE.md) · [DATABASE_AND_API.md](./docs/architecture/DATABASE_AND_API.md) · [PERSISTENCE.md](./docs/architecture/PERSISTENCE.md) · [DECISIONS.md](./docs/architecture/DECISIONS.md) |
| **Security &amp; Compliance** | [SECURITY_AND_AUTH.md](./docs/security-and-compliance/SECURITY_AND_AUTH.md) · [THREAT_MODEL.md](./docs/security-and-compliance/THREAT_MODEL.md) · [COMPLIANCE.md](./docs/security-and-compliance/COMPLIANCE.md) · [POLICY_PACKS.md](./docs/security-and-compliance/POLICY_PACKS.md) · [RISK_REGISTER.md](./docs/security-and-compliance/RISK_REGISTER.md) |
| **Governance &amp; Status** | [PROJECT_STATUS.md](./docs/governance-and-project/PROJECT_STATUS.md) · [CAPSTONE_SUBMISSION_READINESS.md](./docs/governance-and-project/CAPSTONE_SUBMISSION_READINESS.md) · [GOVERNANCE.md](./docs/governance-and-project/GOVERNANCE.md) · [CHANGELOG.md](./docs/governance-and-project/CHANGELOG.md) |
| **Operations &amp; Engineering** | [DEVELOPMENT.md](./docs/operations-and-engineering/DEVELOPMENT.md) · [BACKEND_COLLABORATION.md](./docs/operations-and-engineering/BACKEND_COLLABORATION.md) · [TESTING.md](./docs/operations-and-engineering/TESTING.md) · [DEPLOYMENT.md](./docs/operations-and-engineering/DEPLOYMENT.md) |
| **Legal Baselines** | [PRIVACY_NOTICE.md](./docs/legal/PRIVACY_NOTICE.md) · [COOKIE_NOTICE.md](./docs/legal/COOKIE_NOTICE.md) · [TERMS_AND_CONDITIONS.md](./docs/legal/TERMS_AND_CONDITIONS.md) · [SUBPROCESSORS_AND_DPA.md](./docs/legal/SUBPROCESSORS_AND_DPA.md) · [BREACH_AND_DSAR_POLICY.md](./docs/legal/BREACH_AND_DSAR_POLICY.md) · [DEPLOYMENT_LEGAL_CHECKLIST.md](./docs/legal/DEPLOYMENT_LEGAL_CHECKLIST.md) |

---

## Project Contributors &amp; Platform Roles (GRC208 Group 2)

For academy leadership and instructor grading inspection, the tables below document each active Group 2 participant's official identifiers, assigned **RemediateHQ** platform role, session policy, and active-phase deliverables, followed by rostered members with zero recorded participation.

### Active Participants &amp; Assigned Platform Duties

| Participant Name | Student ID | Email (ICDFA / Platform) | RemediateHQ Role &amp; Session Policy | Platform Duties, SoD Guardrails &amp; Capstone Deliverables |
| :--- | :--- | :--- | :--- | :--- |
| **Samuel Adeoluwa Okunribido** | `2025/GCR/12878` | `gcr2512878@students.icdfa.edu.ng`<br>`samokunribido@outlook.com` | **`SUPER_ADMIN`**<br>`30m` Lock · `12h` Cap | Primary platform governance, role promotions, DSAR approval/release, break-glass queue, session kill-switch, live presence oversight. *(UI/UX, Frontend/Full-Stack, Edge Security, Cloud Hosting &amp; Repo Setup.)* |
| **Dolapo Olayimika Johnson** | `2025/GCR/12672` | `gcr2512672@students.icdfa.edu.ng`<br>`dollyjsonfumsy@gmail.com` | **`SUPER_ADMIN` + `DPO`**<br>`30m` Lock · `12h` Cap | Independent co-Super-Admin for dual-control break-glass &amp; compromise-unlock SoD; designated **Data Protection Officer (DPO)** backup for 7-day DSAR releases. *(Backend API, FastAPI, SQLAlchemy, PostgreSQL, Storage &amp; Seeding.)* |
| **Mohammed Nazir** | `2025/GRC/12799` | `grc2512799@student.icdfa.edu.ng` | **`CONTROL_OWNER`**<br>`20m` Lock · `24h` Cap | Owns Backups &amp; Asset Management controls; submits multi-modal evidence (`v1`/`v2+`), executes CAPA remediations, and verifies control readiness under strict SoD (`403` on self-approval or self-closure). *(Active Phase Execution &amp; QA Review.)* |
| **Ibrahim Abdullahi** | `2025/GCR/12720` | `gcr2512720@students.icdfa.edu.ng`<br>`amicdfa26176@membership.icdfa.edu.ng` | **`EVIDENCE_REVIEWER`**<br>`20m` Lock · `24h` Cap | Independent evidence review (`Accepted`/`Rejected` with mandatory comments), Control Effectiveness Testing (`/testing`), and CAPA verification/closure (`/findings`) under strict SoD (`403` on self-owned items). *(GRC/AML, SoD Verification &amp; Walkthrough Video.)* |
| **Muhammad Ishaq** | `2025/GCR/12657` | `gcr2512657@students.icdfa.edu.ng` | **`CONTROL_OWNER`**<br>`20m` Lock · `24h` Cap | Owns Access Management &amp; Incident Handling controls; submits multi-modal evidence (`v1`/`v2+`) and executes CAPA remediations. Blocked (`403`) from self-approval or self-closure. *(Slides &amp; Cybersecurity/GRC Support.)* |
| **Oluwatimilehin Esther Adeleke** | `2025/GCR/12667` | `gcr2512667@students.icdfa.edu.ng` | **`CONTROL_OWNER`**<br>`20m` Lock · `24h` Cap | Owns Governance &amp; Policy controls; submits compliance documentation (`v1`/`v2+`), remediates governance CAPAs, and exports audit-readiness reports. Blocked (`403`) from self-approval or self-closure. *(Slides &amp; Capstone PDF Documentation.)* |
| **Peter Ibanda** *(Newly Joined — Dec 6, 2026)* | — | `ibanda.pita@gmail.com` | **`USER`** *(Maintained)*<br>`20m` Lock · `24h` Cap | Newly joined project meetings and registered on `2026-12-06`; maintains least-privilege standard **`USER`** access (Case Submission `/cases`, replacement proof `v2+`, Internal Messages `/messages`, and Privacy/DSAR rights `/settings`; blocked `403` from internal GRC modules). |

* *Project Sponsor / Course Supervisor:* **Aminu Idris** (`aminu.idris.149@icdfa.edu.ng`) — **`READ_ONLY_AUDITOR`** (`20m` Lock · `24h` Cap) for full read-only grading inspection across all controls, versioned evidence, tests, CAPAs, audit logs, and CSV/PDF exports (all write actions blocked `403`).

### Rostered Non-Participating Members (Zero Recorded Activity)

The following individuals were drafted onto the Group 2 roster but did not attend project meetings and recorded no contributions to code, documentation, testing, or deliverables:

| Name | ICDFA Email | Attendance &amp; Contribution Status |
| :--- | :--- | :--- |
| **Aggyeman Emmanuel Atta Senior** | `gcr2512666@students.icdfa.edu.ng` | No meetings attended · No recorded contributions |
| **Deborah Ikeoluwapo** | `grc2510228@students.icdfa.edu.ng` | No meetings attended · No recorded contributions |
| **Hussaini** | `grc2510910@students.icdfa.edu.ng` | No meetings attended · No recorded contributions |
| **Janet Jeremiah Akpan** | `grc2510519@students.icdfa.edu.ng` | No meetings attended · No recorded contributions |
| **Mkavter Kevin** | `gcr2512718@students.icdfa.edu.ng` | No meetings attended · No recorded contributions |
| **Muminat Lamidi** | `grc2510942@students.icdfa.edu.ng` | No meetings attended · No recorded contributions |
| **Valerie Akpeme** | `grc2510717@students.icdfa.edu.ng` | No meetings attended · No recorded contributions |
| **Zainab Ibrahim** | `grc2510050@students.icdfa.edu.ng` | No meetings attended · No recorded contributions |

---

## GRC208 Compliance Assurance Disclaimer

> **Non-Certification Notice:** **RemediateHQ** supports structured control evidence collection, independent effectiveness testing, corrective action tracking, and audit readiness using an entirely fictitious Nigerian FinTech dataset (**PayBridge NG**) mapped to **NIST CSF 2.0**. Use of this platform or its exported Assurance Reports and Evidence Indexes **does not** constitute formal regulatory certification, legal attestation, or automatic compliance certification by the Central Bank of Nigeria (CBN), NDPC, or any external accreditation body.
