# Changelog — RemediateHQ

> **Category:** Governance & Project · **Repository:** `https://github.com/deaduramilade/Remediate-HQ`

All notable engineering milestones for **RemediateHQ** (`GRC208 Capstone Group 2 — PayBridge NG`) are recorded below.

## [0.5.0] — 2026-11-22 (3D Brand Identity, Deduplicated Landing/Login UX, PinUI Adaptations & End-to-End Automatic Responsiveness)
### Added / Changed
- Integrated 3D Hero Logo (`rhq-hero-logo-3d.jpg`) as the landing hero backdrop with a closed-loop `DETECT → COLLECT → TEST → REMEDIATE → VERIFY` pentagon circuit and placed the 3D Project Emblem (`rhq-project-emblem-3d.jpg`) across the header mark, `/login` card crest, and `README.md` crest logo.
- Integrated PinUI `TaskCard` (pinned **"Newest Assigned Task & Deadline"** + Priority Action Queue on `/dashboard`) and segmented 6-digit `OtpInput` (`EmailOtpForm.tsx`) aligned to RemediateHQ Dark Command-Center & Light Enterprise themes.
- Deduplicated the landing page (`page.tsx`), interactive Role Evaluation modal (`/login?persona=...`), `/login` side panel (`SessionRetentionCard.tsx`), and shared `AssuranceDisclaimerFooter`.
- Upgraded global viewport sizing (`100dvh`), `.rhq-container` (`320px–1840px+`), mobile table column collapsing, `SlideOverDrawer` breakpoints, and fluid OTP cell sizing across mobile, tablet, desktop, and widescreen viewports (`4c5ed3e`).

## [0.4.0] — 2026-11-20 (PostgreSQL Persistence, Private Storage & Documentation Categorization)
### Added
- Validated SQLAlchemy `DATABASE_URL` checks (`is_placeholder_database_url`, `validate_database_url`, `reset_engine`) rejecting malformed or placeholder DSNs in live/strict mode.
- Switched SQLAlchemy UUID mapping to portable `Uuid(as_uuid=True)` supporting both native PostgreSQL `UUID` columns and automated SQLite test verification.
- Added private object storage service (`storage_service.py`) enforcing path-traversal sanitization, allowed extensions/MIME checks, upload byte limits (`413`), SHA-256 digests, HMAC-signed URLs, and RBAC-gated `/artifact` downloads.
- Wired transactional SQLAlchemy persistence & hydration into `grc_service.py` across all controls, intake, evidence versions, reviews, tests, findings, and audit logs.
- Personified `docs/legal/` notices to RemediateHQ / PayBridge NG and organized project docs into clean categories inside `docs/`.

## [0.3.0] — Reporting, Audit Trail, Admin/Super-Admin Consoles & Seed CLI
### Added
- Built `/reports` (100% live filter parity, CSV CWE-1236 formula escaping, `%PDF-1.4` export, non-certification disclaimer), `/audit-log`, `/admin`, `/super-admin` (role promotion revoking 24h sessions, kill-switch, auth governance telemetry), and idempotent `backend/app/db/seed.py`.

## [0.2.0] — Authentication, Closed-Loop GRC Workflows & PayBridge NG Seed
### Added
- Delivered `/login` (Cloudflare Turnstile, Passwordless Email OTP, Google & Microsoft OAuth PKCE, `24h` User vs. `12h` Admin strict non-sliding sessions).
- Built `/dashboard` (pinned task, 4-card KPI grid, filters), `/controls` (`15` NIST CSF 2.0 controls, `CTL-02`), `/evidence` (`25` items, `EV-014` expired, `EV-019` `v1`/`v2`), `/testing`, and `/findings` (`8` findings, `FND-04` overdue/reopened, SoD `403`, automated notifications).

## [0.1.0] — Initial Monorepo Scaffold
### Added
- Initialized FastAPI + Next.js monorepo (`frontend/`, `backend/`), hardened `.gitignore`, clean `.env.example`, PostgreSQL 9-table schema, and project charter (`19ebad2`).
