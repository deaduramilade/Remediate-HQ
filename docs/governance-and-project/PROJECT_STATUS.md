# Project Status — RemediateHQ

> **Category:** Governance & Project · **Repository:** `https://github.com/deaduramilade/Remediate-HQ`  
> **Phase:** Items 3 & 4 Verified Locally (Auth/Session Hardening, Storage & Notification Wiring, Reporting Parity, 10-Scenario Demo Verification & Submission Readiness)  
> **Target Deadline:** **December 15, 2026 at 11:59 PM WAT**

## 1. Completed Milestones

- **Step 1 — Foundation & Schema:** Initialized Next.js + FastAPI monorepo, hardened `.gitignore`, clean `.env.example`, PostgreSQL 9-table DDL ([schema.sql](../../backend/app/db/schema.sql)), and SQLAlchemy ORM ([models/grc.py](../../backend/app/models/grc.py)).
- **Step 2 — Edge Security, Auth & Non-Sliding Sessions:** Implemented Cloudflare Turnstile verification (`TurnstileGate.tsx`), rate-limited (`5/15m`) hashed 6-digit Passwordless Email OTP (`3`-strike lockout), Google & Microsoft OAuth 2.0 PKCE `S256`, and strict `24h` User vs. `12h` Admin `HttpOnly; SameSite=Lax` sessions (`verify_auth.py` passed).
- **Step 3 — Closed-Loop GRC Workflows & PayBridge NG Seed:** Delivered `/dashboard` (pinned newest task + KPI cards + Priority Action Queue + filters), `/controls` (15 controls mapped to NIST CSF 2.0, `CTL-02` decoupled invariant), `/evidence` (25 items, multi-modal intake, auto-assignment, `EV-014` expired, `EV-019` immutable `v1` rejected + `v2` retained), `/testing` (independent testing), `/findings` (8 findings, `FND-04` overdue & reopened, SoD `403`, Trigger 3 completion email) (`verify_step3_grc.py` passed).
- **Step 4 — Reporting Parity, Audit Log, Admin & Super-Admin:** Built `/reports` (100% live-filter CSV/PDF exports with CWE-1236 escaping & non-certification disclaimer), `/audit-log` (immutable trail including `ATTACHMENT_ACCESS_DENIED`), `/admin`, `/super-admin` (role promotion session revocation + session kill-switch + governance status), and `seed.py` (`verify_step4.py` passed).
- **Items 2, 3 & 4 — Live Hardening, Responsive UI & Capstone Readiness:** Hardened non-dev fail-closed auth/session/Turnstile/OAuth checks (`verify_item3.py`), verified SQLAlchemy persistence, `--strict` idempotent seeding & private storage isolation (`verify_item2.py`), verified all 10 live demo scenarios + submission checklist (`verify_item4.py`), and published [CAPSTONE_SUBMISSION_READINESS.md](./CAPSTONE_SUBMISSION_READINESS.md) covering the 200–300 word abstract, PDF report contents, 8–12 min script, 11-slide outline, and Group 2 contribution matrix.

---

## 2. Open Pre-Production / Defense Items

| Track | Item | Status |
| :--- | :--- | :--- |
| **Cloud Provisioning** | Configure live PostgreSQL DSN, Cloudflare Turnstile keys, Cloudflare R2/S3 bucket, Resend/SMTP credentials, and OAuth callbacks in deployed `.env` / platform secrets. | Pending Live Credentials |
| **PostgreSQL Live Run** | Execute `PYTHONPATH=backend python -m app.db.seed --strict` twice against the external PostgreSQL instance and run `REVOKE UPDATE, DELETE ON audit_logs FROM app_user;`. | Pending External Live DB |
| **Final E-Campus Upload** | Render final PDF report & slide deck from [CAPSTONE_SUBMISSION_READINESS.md](./CAPSTONE_SUBMISSION_READINESS.md), record 8–12 min walkthrough video, and submit on E-Campus before Dec 15, 2026 (11:59 PM WAT). | Ready to Record / Package |
