# RemediateHQ — Control Evidence and Compliance Assurance Platform

![RemediateHQ 3D Hero Logo](./frontend/public/brand/rhq-hero-logo-3d.jpg)

**GRC208 Capstone Project (Group 2)** · Nigerian FinTech Domain (**PayBridge NG** — Fictitious Dataset) · Mapped to **NIST CSF 2.0**

| Brand Asset | Path | Purpose |
| :--- | :--- | :--- |
| **3D Hero Logo Lockup** | [`frontend/public/brand/rhq-hero-logo-3d.jpg`](./frontend/public/brand/rhq-hero-logo-3d.jpg) | Landing hero banner & defense slide title graphic |
| **3D Project Emblem Crest** | [`frontend/public/brand/rhq-project-emblem-3d.jpg`](./frontend/public/brand/rhq-project-emblem-3d.jpg) | PDF Project Report cover medallion & GRC208 NIST CSF 2.0 seal |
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

## Project Contributors (GRC208 Group 2)

- **Samuel Adeoluwa Okunribido** — UI/UX, Frontend/Full-Stack, Cloud Hosting
- **Dolapo Olayimika Johnson** — Backend/DB/Full-Stack
- **Ibrahim Abdullahi** — GRC/AML, Effectiveness Testing, Walkthrough Video
- **Oluwatimilehin Esther Adeleke** — Slides & Documentation
- **Muhammad Ishaq** — Slides & Cybersecurity/GRC Support
- *Project Sponsor / Supervisor:* Aminu Idris (`GRC208 Capstone`)

---

## GRC208 Compliance Assurance Disclaimer

> **Non-Certification Notice:** **RemediateHQ** supports structured control evidence collection, independent effectiveness testing, corrective action tracking, and audit readiness using an entirely fictitious Nigerian FinTech dataset (**PayBridge NG**) mapped to **NIST CSF 2.0**. Use of this platform or its exported Assurance Reports and Evidence Indexes **does not** constitute formal regulatory certification, legal attestation, or automatic compliance certification by the Central Bank of Nigeria (CBN), NDPC, or any external accreditation body.
