<div align="center">
  <img src="./frontend/public/brand/rhq-project-emblem-3d.jpg" alt="RemediateHQ 3D Project Emblem Crest" width="140" />

  <h1>RemediateHQ</h1>
  <p><strong>Control Evidence and Compliance Assurance Platform</strong></p>
  <p>
    <strong>GRC208 Capstone Project (Group 2)</strong> · Nigerian FinTech Domain (<strong>PayBridge NG</strong> — Fictitious Dataset) · Mapped to <strong>NIST CSF 2.0</strong>
  </p>
  <p>
    <a href="./docs/governance-and-project/PROJECT_STATUS.md">Project Status</a> ·
    <a href="./docs/governance-and-project/CAPSTONE_SUBMISSION_READINESS.md">Submission Readiness</a> ·
    <a href="./docs/README.md">Documentation Hub</a> ·
    <a href="./docs/architecture/ARCHITECTURE.md">Architecture</a> ·
    <a href="./docs/security-and-compliance/SECURITY_AND_AUTH.md">Security &amp; Auth</a>
  </p>

  <br />
  <img src="./frontend/public/brand/rhq-hero-logo-3d.jpg" alt="RemediateHQ 3D Hero Logo" width="100%" />
</div>

<br />

| Brand Asset | Path | Purpose |
| :--- | :--- | :--- |
| **3D Project Emblem Crest** | [`frontend/public/brand/rhq-project-emblem-3d.jpg`](./frontend/public/brand/rhq-project-emblem-3d.jpg) | Header crest logo, **RHQ** navigation mark, `/login` card crest, and PDF cover seal |
| **3D Hero Logo Lockup** | [`frontend/public/brand/rhq-hero-logo-3d.jpg`](./frontend/public/brand/rhq-hero-logo-3d.jpg) | Landing hero backdrop & defense slide title graphic |
| **Vector Brand Kit (`.svg`)** | [`frontend/public/brand/`](./frontend/public/brand/) | Scalable `rhq-logo-vector.svg`, `rhq-hero-logo.svg`, and `rhq-project-emblem.svg` |

RemediateHQ is a centralized Control Evidence and Compliance Assurance Platform designed to replace fragmented spreadsheets, email chains, and shared drives with closed-loop, auditable governance across security controls, evidence requests, independent effectiveness testing, corrective actions (CAPA), and immutable audit trails.

---

## Core Compliance & Security Invariants

1. **Decoupled Evidence vs. Effectiveness:** Uploading or accepting supporting evidence (`evidence_status`) **never** automatically marks a control as `Effective`. Controls maintain independent `evidence_status` and `effectiveness_status` (`Not Assessed`, `Effective`, `Ineffective`).
2. **Server-Side Segregation of Duties (SoD):** Control Owners (`owner_id === current_user.id`) cannot approve/reject their own evidence, test their own controls, or verify closure of their own findings (`403 Forbidden`), even when holding `ADMIN` or `SUPER_ADMIN` privileges.
3. **Immutable Evidence Version History:** Submitting replacement artifacts appends `v(n+1)` while permanently retaining prior versions (`v1`, `v2`, ...) and mandatory reviewer rejection comments.
4. **Strict Non-Sliding Session Governance:**
   - **Standard Users** (`CONTROL_OWNER`, `EVIDENCE_REVIEWER`, `READ_ONLY_AUDITOR`): **24 hours max** (`created_at + 24h`).
   - **Admins & Super-Admins** (`ADMIN`, `SUPER_ADMIN`): **12 hours strict** (`created_at + 12h`), with automatic session revocation upon privilege elevation.
5. **Cloudflare Edge & Multi-Modal Auth:** Protected by Cloudflare WAF & Turnstile verification prior to dispatching 6-digit Passwordless Email OTPs (10-minute TTL) or initiating Google / Microsoft Entra ID OAuth 2.0 (PKCE) flows.
6. **Zero Hardcoded Secrets:** All configuration loads exclusively from environment variables via `.env` (never committed).

---

## Project Status Overview (Done · Partially Done · Next to Do)

Full milestone details and pre-defense checklists live in [PROJECT_STATUS.md](./docs/governance-and-project/PROJECT_STATUS.md) and [CAPSTONE_SUBMISSION_READINESS.md](./docs/governance-and-project/CAPSTONE_SUBMISSION_READINESS.md).

| Stage | Current Summary | Verification / Target |
| :--- | :--- | :--- |
| **Done** | Full Next.js + FastAPI platform covering auth (`Turnstile`, `OTP`, `OAuth PKCE`, `24h`/`12h` strict sessions), all 9 GRC portal routes, PinUI `TaskCard` & `OtpInput`, 3D Emblem/Hero brand integration, mobile-to-widescreen (`320px–1840px+`) responsive UI, CSV/PDF live-parity reports, `/audit-log`, `/admin`, `/super-admin`, and PayBridge NG seed edge cases (`CTL-02`, `EV-014`, `EV-019`, `FND-04`). | `20/20` Python `py_compile`, `6/6` backend suites, `tsc --noEmit`, `14/14` `next build` routes passing |
| **Partially Done** | External PostgreSQL persistence, Cloudflare Turnstile, Google/Microsoft OAuth PKCE, Resend/SMTP notifications, and private S3/R2 storage are wired via environment variables and verified locally with SQLite/test fixtures; live cloud execution awaits external `.env` credentials (`DATABASE_URL` currently unset). | Pending external `.env` & live PostgreSQL instance |
| **Next to Do** | Provision live `.env` secrets, execute `PYTHONPATH=backend python -m app.db.seed --strict` twice against live PostgreSQL + revoke audit log `UPDATE`/`DELETE`, smoke-test responsive views in staging, export PDF report & 11-slide deck, and record the 8–12 min 10-scenario video. | **December 15, 2026 (11:59 PM WAT)** E-Campus submission |

---

## Repository Structure

```text
REMEDIATE-HQ/
├── frontend/                  # Next.js App Router + TypeScript + Tailwind CSS UI
├── backend/                   # Python FastAPI + Pydantic + SQLAlchemy API & PostgreSQL DDL
├── docs/                      # Architecture, Database/API, Design, Security & Charter specs
├── charter.md                 # Project Charter (Authoritative Scope & Governance)
├── GEMINI.md                  # Engineering & Security Guardrails
├── .env.example               # Safe non-secret environment template
├── .gitignore                 # Hardened ignore rules (.skills/, .env*, secrets, DBs, artifacts)
└── README.md
```

---

## Local Setup Instructions

### 1. Configure Environment Variables
Copy the safe template to local environment files (never commit `.env` or `.env.local` files):

```bash
cp .env.example .env
cp .env.example frontend/.env.local
```

Populate `.env` and `frontend/.env.local` with your local PostgreSQL DSN, Cloudflare Turnstile keys, Email provider credentials (Resend/SMTP), and Google/Microsoft OAuth credentials.

### 2. Frontend Setup (`frontend/`)
Requires **Node.js 20+** and **npm**:

```bash
cd frontend
npm install
npm run dev
```

The frontend command-center shell runs at `http://localhost:3000`.

### 3. Backend Setup (`backend/`)
Requires **Python 3.12+** and **PostgreSQL 15+**:

```bash
cd backend
python -m venv .venv
# Windows PowerShell: .venv\Scripts\Activate.ps1
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

See [docs/operations-and-engineering/DEVELOPMENT.md](docs/operations-and-engineering/DEVELOPMENT.md) and [backend/app/db/schema.sql](backend/app/db/schema.sql) for database schema initialization, seeding, and integration guidance.

---

## Project Contributors & Active Participants (GRC208 Group 2)

For academy leadership and instructor grading inspection, the table below lists active Group 2 participants, their official ICDFA / GitHub identifiers, and their active-phase deliverables:

| Participant Name | Student ID | ICDFA Email | GitHub Email | Active Phase Role &amp; Contributions |
| :--- | :--- | :--- | :--- | :--- |
| **Samuel Adeoluwa Okunribido** | `2025/GCR/12878` | `gcr2512878@students.icdfa.edu.ng` | `samokunribido@outlook.com` | UI/UX, Frontend/Full-Stack, Edge Security (`Turnstile`, `OTP`, `SSO`), Cloud Hosting &amp; Repo Setup |
| **Mohammed Nazir** | `2025/GRC/12799` | `grc2512799@student.icdfa.edu.ng` | `grc2512799@student.icdfa.edu.ng` | Active Participant — GRC208 Capstone Group 2 Phase Execution &amp; Review |
| **Muhammad Ishaq** | `2025/GCR/12657` | `gcr2512657@students.icdfa.edu.ng` | `gcr2512657@students.icdfa.edu.ng` | Slides &amp; Cybersecurity / GRC Support |
| **Dolapo Olayimika Johnson** | — | — | — | Backend/DB/Full-Stack (`FastAPI`, `SQLAlchemy`, `PostgreSQL`, `seed.py`, `storage_service.py`) |
| **Ibrahim Abdullahi** | — | — | — | GRC/AML, Effectiveness Testing, SoD Verification &amp; Walkthrough Video |
| **Oluwatimilehin Esther Adeleke** | — | — | — | Slides &amp; Capstone PDF Documentation |

* *Project Sponsor / Supervisor:* **Aminu Idris** (`GRC208 Capstone`)

---

## GRC208 Compliance Assurance Disclaimer

> **Non-Certification Notice:** **RemediateHQ** supports structured control evidence collection, independent effectiveness testing, corrective action tracking, and audit readiness using an entirely fictitious Nigerian FinTech dataset (**PayBridge NG**) mapped to **NIST CSF 2.0**. Use of this platform or its exported Assurance Reports and Evidence Indexes **does not** constitute formal regulatory certification, legal attestation, or automatic compliance certification by the Central Bank of Nigeria (CBN), NDPC, or any external accreditation body.
