<div align="center">
  <img src="./frontend/public/brand/rhq-project-emblem-3d.jpg" alt="RemediateHQ 3D Project Emblem Crest" width="140" />

  <h1>RemediateHQ</h1>
  <p><strong>Control Evidence and Compliance Assurance Platform</strong></p>
  <p>
    <strong>GRC208 Capstone Project (Group 2)</strong> · Nigerian FinTech Domain (<strong>PayBridge NG</strong> — Fictitious Dataset) · Mapped to <strong>NIST CSF 2.0</strong>
  </p>

  <p>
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
    A["1. Detect &amp; Intake<br/>/controls · /evidence<br/>Auto-assign + Admin/Owner alerts"] --> B["2. Collect Evidence<br/>Immutable v1..vn stack<br/>EV-019 v1 Rejected + v2 kept"]
    B --> C["3. Independent Test<br/>/testing (SoD 403 enforced)<br/>CTL-02 Accepted != Effective"]
    C --> D["4. Remediate CAPA<br/>/findings<br/>FND-04 Overdue &amp; Reopened"]
    D --> E["5. Verify &amp; Report<br/>Trigger 3 Submitter Email<br/>100% Parity CSV/PDF + Audit Log"]
```

---

## Core Compliance &amp; Security Invariants

1. **Decoupled Evidence vs. Effectiveness:** Uploading or accepting supporting evidence (`evidence_status`) **never** automatically marks a control as `Effective`. Controls maintain independent `evidence_status` and `effectiveness_status` (`Not Assessed`, `Effective`, `Ineffective`).
2. **Server-Side Segregation of Duties (SoD):** Control Owners (`owner_id === current_user.id`) cannot approve/reject their own evidence, test their own controls, or verify closure of their own findings (`403 Forbidden`), even when holding `ADMIN` or `SUPER_ADMIN` privileges.
3. **Immutable Evidence Version History &amp; Audit Trail:** Submitting replacement artifacts appends `v(n+1)` while permanently retaining prior versions (`v1`, `v2`, ...) and mandatory reviewer rejection comments. Security and workflow events write to an append-only audit ledger (`ATTACHMENT_ACCESS_DENIED`, `SESSION_REVOKED_KILLSWITCH`, `REPORT_EXPORTED`).
4. **Strict Non-Sliding Session Governance (Clamped to Current Role):**
   - **Standard Users** (`CONTROL_OWNER`, `EVIDENCE_REVIEWER`, `READ_ONLY_AUDITOR`): **24 hours max** (`created_at + 24h`).
   - **Admins &amp; Super-Admins** (`ADMIN`, `SUPER_ADMIN`): **12 hours strict** (`created_at + 12h`), with automatic session revocation on role elevation and active TTL clamping (`_effective_session_expiry`) so a privileged session can never display or exceed 12h.
   - **Cloudflare Turnstile Session Lock:** every session locks after **20 minutes** (Standard Users) or **30 minutes** (Admins &amp; Super-Admins) from sign-in or its last check. Protected APIs then return `423 Locked` until the same session passes a fresh Cloudflare Turnstile challenge (`POST /api/auth/session/resume`). Resuming never extends the 24h / 12h absolute cap, and revoked or expired sessions cannot be resumed.
5. **Cloudflare Edge, Multi-Modal Auth &amp; Fail-Closed Config:** Protected by Cloudflare WAF &amp; Turnstile verification prior to dispatching 6-digit Passwordless Email OTPs (`10m` TTL, `5/15m` rate limit, 3-strike lockout) or initiating Google / Microsoft Entra ID OAuth 2.0 (PKCE `S256`) flows. Zero hardcoded secrets—all configuration loads via `.env` (never committed).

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
| **Done** | Full Next.js + FastAPI platform covering Turnstile + Email OTP + OAuth PKCE auth, sign-in/sign-up Web Audio chimes &amp; soft marimba sign-out cues + transactional login/welcome emails, `24h`/`12h` strict non-sliding sessions + `20m`/`30m` Cloudflare Turnstile lock/resume (`423` + `SessionLockedGate`), `/settings` (editable display name, user preferences, personal session tracker), all `10` GRC portal routes + public `/privacy`, `/cookies`, `/terms`, bottom FAQ &amp; 4-column footer, concise site-wide UX copy, strict `0.2cm` full-width `.rhq-container` margins, PinUI `TaskCard`, `OtpInput`, &amp; native `PresenceCards`, activity-responsive profile-only Admin Work-Time Tracker, Admin Online Presence Badges, Corner Login/Logout Banner, in-app Admin Attendance Log, interactive Work &amp; Deadline Calendar, WAT CAPA SLA countdowns, CSV/PDF live-parity reports, and PayBridge NG seed edge cases (`CTL-02`, `EV-014`, `EV-019`, `FND-04`). | Python `py_compile` across `backend/app/`, `verify_session_ttl_clamp.py` (`4/4`), `verify_session_turnstile_lock.py` (`7/7`), `verify_account_presence_worktime.py` (`8/8`), `seed --validate-only`, `tsc --noEmit`, `18/18` `next build` routes passing (`feat/session-turnstile-lock`) |
| **Partially Done** | External PostgreSQL persistence, Cloudflare Turnstile live siteverify, Google/Microsoft OAuth PKCE exchanges, Resend/SMTP email delivery (`queued_sandbox` in local dev), and private S3/R2 object storage are wired via environment variables and verified locally with in-memory/dev fixtures; live cloud execution awaits external `.env` credentials (`DATABASE_URL` currently unset locally). | Pending external `.env` &amp; live PostgreSQL instance |
| **Next to Do** | Merge `feat/session-turnstile-lock` into `main` when approved, provision live `.env` secrets, execute `PYTHONPATH=backend python -m app.db.seed --strict` twice against live PostgreSQL + revoke audit log `UPDATE`/`DELETE`, smoke-test responsive views in a live Chromium browser / staging, export PDF report &amp; 11-slide deck, and record the 8–12 min walkthrough video. | **December 15, 2026 (11:59 PM WAT)** E-Campus submission |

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

Populate `.env` and `frontend/.env.local` with your PostgreSQL DSN, Cloudflare Turnstile keys, Email provider credentials (`RESEND_API_KEY` or SMTP), Google/Microsoft OAuth credentials, and S3/R2 or `PRIVATE_STORAGE_DIR` settings.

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

## Project Contributors &amp; Active Participants (GRC208 Group 2)

For academy leadership and instructor grading inspection, the table below lists active Group 2 participants, their official ICDFA / GitHub identifiers, and their active-phase deliverables:

| Participant Name | Student ID | ICDFA Email | GitHub Email | Active Phase Role &amp; Contributions |
| :--- | :--- | :--- | :--- | :--- |
| **Samuel Adeoluwa Okunribido** | `2025/GCR/12878` | `gcr2512878@students.icdfa.edu.ng` | `samokunribido@outlook.com` | UI/UX, Frontend/Full-Stack, Edge Security (`Turnstile`, `OTP`, `SSO`), Cloud Hosting &amp; Repo Setup |
| **Mohammed Nazir** | `2025/GRC/12799` | `grc2512799@student.icdfa.edu.ng` | `grc2512799@student.icdfa.edu.ng` | Active Participant — GRC208 Capstone Group 2 Phase Execution &amp; Review |
| **Muhammad Ishaq** | `2025/GCR/12657` | `gcr2512657@students.icdfa.edu.ng` | `gcr2512657@students.icdfa.edu.ng` | Slides &amp; Cybersecurity / GRC Support |
| **Dolapo Olayimika Johnson** | `2025/GCR/12672` | `gcr2512672@students.icdfa.edu.ng` | `dollyjsonfumsy@gmail.com` | Backend/DB/Full-Stack (`FastAPI`, `SQLAlchemy`, `PostgreSQL`, `seed.py`, `storage_service.py`) |
| **Ibrahim Abdullahi** | `2025/GCR/12720` | `gcr2512720@students.icdfa.edu.ng` | `amicdfa26176@membership.icdfa.edu.ng` | GRC/AML, Effectiveness Testing, SoD Verification &amp; Walkthrough Video |
| **Oluwatimilehin Esther Adeleke** | `2025/GCR/12667` | `gcr2512667@students.icdfa.edu.ng` | `gcr2512667@students.icdfa.edu.ng` | Slides &amp; Capstone PDF Documentation |

* *Project Sponsor / Supervisor:* **Aminu Idris** (`GRC208 Capstone`)

---

## GRC208 Compliance Assurance Disclaimer

> **Non-Certification Notice:** **RemediateHQ** supports structured control evidence collection, independent effectiveness testing, corrective action tracking, and audit readiness using an entirely fictitious Nigerian FinTech dataset (**PayBridge NG**) mapped to **NIST CSF 2.0**. Use of this platform or its exported Assurance Reports and Evidence Indexes **does not** constitute formal regulatory certification, legal attestation, or automatic compliance certification by the Central Bank of Nigeria (CBN), NDPC, or any external accreditation body.
