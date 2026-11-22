# Project Status — RemediateHQ

> **Category:** Governance & Project · **Repository:** `https://github.com/deaduramilade/Remediate-HQ`  
> **Phase:** Local Platform, Auth/GRC Invariants & Responsive UI Verified · Awaiting Live `.env` Cloud Provisioning & Final E-Campus Packaging  
> **Last Verified:** `2026-11-22` · **Target Deadline:** **December 15, 2026 at 11:59 PM WAT**

---

## 1. What Has Been Done (Completed & Verified Locally)

### Core Architecture, Security & Compliance Backend (`backend/`)
- **Step 1 — Foundation & Schema:** Initialized Next.js + FastAPI monorepo, hardened `.gitignore` (`.skills/`, `.env*`, `storage/private`, local DB/build artifacts ignored), clean `.env.example`, PostgreSQL 9-table DDL ([schema.sql](../../backend/app/db/schema.sql)), and SQLAlchemy ORM ([models/grc.py](../../backend/app/models/grc.py)).
- **Step 2 — Edge Security, Auth & Non-Sliding Sessions:** Implemented Cloudflare Turnstile verification (`TurnstileGate.tsx`), rate-limited (`5/15m`) hashed 6-digit Passwordless Email OTP (`3`-strike `401 -> 401 -> 403` lockout), Google & Microsoft OAuth 2.0 PKCE `S256` with CSRF state validation (`403`), and strict non-sliding `24h` User vs. `12h` Admin/Super-Admin `HttpOnly; SameSite=Lax` sessions.
- **Step 3 — Closed-Loop GRC Workflows & PayBridge NG Seed:** Implemented workload auto-assignment, decoupled Evidence vs. Control Effectiveness state tracking (`15` NIST CSF 2.0 controls including `CTL-02`), multi-modal evidence intake with `https://` validation and immutable `v1..vn` retention (`25` entries including `EV-014` expired and `EV-019` `v1` rejected + `v2`), independent control testing, CAPA findings (`8` findings including overdue/reopened `FND-04`), server-side Segregation of Duties (`403 Forbidden`), and automated email notification triggers `(a)` Admin/Super-Admin intake alert, `(b)` Owner designation + pinned task, and `(c)` Submitter closure solution email.
- **Step 4 — Reporting Parity, Audit Trail, Admin & Super-Admin:** Built single-source `/reports` (`100%` live-filter CSV/PDF parity, CWE-1236 formula neutralization, embedded non-certification disclaimer), `/audit-log` (immutable event trail including `403` `ATTACHMENT_ACCESS_DENIED`), `/admin` control CRUD & standard user management, `/super-admin` privilege promotion (auto-revoking existing `24h` sessions) & session kill-switch, and private storage RBAC isolation (`storage_service.py`).

### Brand Identity, Responsive UI & UX Upgrades (`frontend/`)
- **3D Project Emblem & Hero Logo Integration:** Generated and integrated [rhq-project-emblem-3d.jpg](../../frontend/public/brand/rhq-project-emblem-3d.jpg) (header mark, `/login` card crest, `README.md` crest logo) and [rhq-hero-logo-3d.jpg](../../frontend/public/brand/rhq-hero-logo-3d.jpg) (landing hero backdrop + defense visual).
- **PinUI Interactive Components:** Adapted `TaskCard` (pinned **"Newest Assigned Task & Deadline"** card + Priority Action Queue on `/dashboard`) and segmented 6-digit `OtpInput` (`EmailOtpForm.tsx`) with `inputMode="numeric"`, `autoComplete="one-time-code"`, paste handling, and Light Enterprise / Dark Command-Center theme alignment.
- **Deduplicated Landing & `/login` Experience:** Upgraded `/` with sticky navigation, closed-loop SVG circuit backdrop, interactive 3-tab PayBridge NG **Live Control Assurance State** preview (`CTL-02`, `EV-019`, `FND-04`), deduplicated 4-stage workflow grid, Role Evaluation modal (`/login?persona=...`), single-card `/login` session retention panel, and shared `AssuranceDisclaimerFooter`.
- **End-to-End Automatic Responsiveness:** Added Next.js `viewport` settings (`100dvh`), fluid `.rhq-container` (`320px` mobile up to `1840px+` widescreen), mobile-collapsing table metadata (`hidden md:table-cell` + inline `md:hidden` summaries) across all 9 portal routes (`/dashboard`, `/controls`, `/evidence`, `/testing`, `/findings`, `/reports`, `/audit-log`, `/admin`, `/super-admin`), fluid OTP cell sizing (`clamp(32px, 9.8vw, 48px)`), and responsive `SlideOverDrawer` widths.

### Latest Verified Checks
- `py_compile`: `20/20` Python modules under `backend/app/` compiled cleanly (`exit code 0`).
- `app.db.seed --validate-only`: Verified `15` controls, `25` evidence items, `22` evidence versions, `8` findings, `11` control tests, `9` users, `4` audit logs, and all mandatory PayBridge NG edge cases (`exit code 0`).
- **Backend Suites (`6/6` passed against local/SQLite/in-memory fixtures):** `verify_auth.py` (`5/5`), `verify_step3_grc.py` (`5/5`), `verify_step4.py` (`5/5`), `verify_item2.py` (`4/4`), `verify_item3.py` (`3/3`), `verify_item4.py` (`4/4`).
- **Frontend Build:** `npx tsc --noEmit` (`exit code 0`) and `npm run build` (`14/14` static/app routes compiled cleanly, `exit code 0`).

---

## 2. What Is Partially Done (Wired in Code, Pending Live External Credentials)

| Track | Implemented Scope | What Remains for Live Completion |
| :--- | :--- | :--- |
| **PostgreSQL Persistence** | SQLAlchemy 2.0 ORM, portable `Uuid` columns, strict `DATABASE_URL` validation, and `--strict` idempotent seed verified locally via SQLite (`verify_item2.py`). | `ENV_DATABASE_URL` is currently unset locally; must run against a live PostgreSQL instance using real `.env` credentials. |
| **Cloudflare Turnstile & OAuth SSO** | `TurnstileGate.tsx`, fail-closed backend Turnstile check, Google & Microsoft OAuth 2.0 PKCE `S256` endpoints, and state validation implemented (`503` guard when unset). | Live end-to-end callback verification requires real Turnstile site/secret keys and Google/Microsoft OAuth app credentials in `.env`. |
| **Email Notifications (Triggers 1–3)** | Notification dispatch matrix (Admins on intake, Owner on designation, Original Submitter with solution on CAPA closure) verified locally with synthetic logs. | Live email delivery requires provisioning `RESEND_API_KEY` or SMTP credentials in deployed environment variables. |
| **Private Object Storage (S3 / R2)** | `storage_service.py` enforces path sanitization, MIME/extension checks, size limits (`413`), SHA-256 digests, HMAC URLs, and RBAC `403` guards locally. | Live S3/R2 bucket read/write verification awaits production storage credentials and bucket bindings. |

---

## 3. What Is Next to Do (Team & December 15, 2026 Submission Roadmap)

1. **Provision Live `.env` & Seed External PostgreSQL:** Populate untracked `.env`, `backend/.env`, and `frontend/.env.local` with real PostgreSQL, Turnstile, Resend/SMTP, OAuth, and S3/R2 secrets, run `PYTHONPATH=backend python -m app.db.seed --strict` twice (confirming `0` duplicates), and execute `REVOKE UPDATE, DELETE ON audit_logs FROM app_user;`.
2. **Staging Browser & Viewport QA:** Smoke-test all 10 demo scenarios across live OAuth/Turnstile/email/storage integrations and visually inspect responsive viewports (`320px`, `768px`, `1280px`, `1920px+`) in Light and Dark themes.
3. **Assemble Final PDF Report & Slide Deck:** Compile the final GRC208 PDF report (using the `223`-word executive abstract and checklist in [CAPSTONE_SUBMISSION_READINESS.md](./CAPSTONE_SUBMISSION_READINESS.md)), render the 11-slide defense deck, and record final Group 2 contributor sign-offs.
4. **Record Walkthrough Video & Submit to E-Campus:** Record the 8–12 minute live walkthrough covering Scenarios 1–10 against the running app and upload the final package before **December 15, 2026 at 11:59 PM WAT**.
