# Changelog — RemediateHQ

> **Category:** Governance & Project · **Repository:** `https://github.com/deaduramilade/Remediate-HQ`

All notable engineering milestones for **RemediateHQ** (`GRC208 Capstone Group 2 — PayBridge NG`) are recorded below.

## [0.8.1] — 2026-11-29 (Mandatory Post-Signup Passkey Enrollment, Multi-Device Revocation & OTP Device Recovery)
### Added / Changed
- **Mandatory Post-Signup Passkey Enrollment:** Added `users.requires_passkey_enrollment` (`schema.sql`, `models/grc.py`, `_ensure_session_lock_column`) flagging newly registered Email OTP accounts until at least one passkey is bound (keeping pre-seeded PayBridge NG personas exempt) and guiding new users straight to `/settings?enroll_passkey=1`.
- **Passkey-First `/login` & Forgotten-Device Recovery:** Promoted **Passkey (FIDO2)** to the primary default tab on `/login` beside **Email OTP (New Device / Recovery)**; returning OTP logins when passkeys exist flag `is_otp_recovery=true`, emit `OTP_DEVICE_RECOVERY_LOGIN` + security recovery email, and let users choose between enrolling a new permanent passkey or continuing temporary single-session access on a shared device.
- **Multi-Device Passkey Lifecycle & Audit Alerts:** Standardized immutable audit events (`PASSKEY_ENROLLED`, `PASSKEY_REVOKED`, `OTP_DEVICE_RECOVERY_LOGIN`), added security email alerts on enrollment/revocation (`dispatch_passkey_security_email`), and re-enabled enrollment if all passkeys are revoked for non-seed accounts.
- **Capstone Docs & Verification:** Updated `CAPSTONE_SUBMISSION_READINESS.md`, `SECURITY_AND_AUTH.md`, `THREAT_MODEL.md`, `DATABASE_AND_API.md`, `PROJECT_STATUS.md`, and expanded `verify_account_presence_worktime.py` to `10/10` PASS.

## [0.8.0] — 2026-11-29 (Passwordless Email OTP + FIDO2/WebAuthn Passkeys, OAuth Removal & Railway Production Hardening)
### Added / Changed
- **Removed Google & Microsoft OAuth:** Removed `/api/auth/oauth/*` endpoints, OAuth PKCE helpers, `OAuthProviderButtons.tsx`, and Google/Microsoft env placeholders from `.env.example` and `config.py`.
- **Added FIDO2 / WebAuthn Passkeys:** Built [passkey_service.py](../../backend/app/services/passkey_service.py), `user_passkeys` table/ORM, `/api/auth/passkeys` & `/api/auth/passkey/{register,login}/{options,verify}`, [webauthn-client.ts](../../frontend/src/lib/webauthn-client.ts), [PasskeyAuthPanel.tsx](../../frontend/src/components/auth/PasskeyAuthPanel.tsx) on `/login`, and passkey enrollment/removal controls on `/settings`.
- **Railway Deployment Hardening:** Added `cryptography` to `backend/requirements.txt`, merged `CORS_ORIGINS` + `CORS_ALLOWED_ORIGINS` in `config.py`, and updated `api-config.ts` to support `NEXT_PUBLIC_API_URL` / `NEXT_PUBLIC_API_BASE_URL` without falling back to `localhost` in production builds.
- **Verification:** Expanded `backend/tests/verify_account_presence_worktime.py` to `9/9` PASS with full cryptographic ES256 passkey registration, login, challenge replay, origin, sign_count clone, and cross-user `403` tests.

## [0.7.1] — 2026-11-24 (Activity-Responsive Admin Work Timer & WAT CAPA SLA Countdown)
### Added / Changed
- **Activity-Responsive Work Timer:** Upgraded `PortalSessionProvider.tsx`, `auth-client.ts`, `settings/page.tsx`, and `session_service.py` (`PresenceHeartbeatPayload.event_type` + `client_elapsed_seconds`) so active input (`mousemove`, `keydown`, `pointerdown`, `scroll`, `wheel`, `touchstart`) resets the timer (`0s` credit) while static idle (`> 10s`, `<= 90s`/tick) and away/hidden/blur/tab-close (`visibilitychange`, `blur`, `pagehide`, `beforeunload`, `<= 300s` cap) account bounded intervals without runaway clocks. Stripped numeric hours from `get_admin_calendar` work-session subtitles so work hours render strictly inside `/settings` -> Account.
- **Findings/CAPA WAT SLA Countdown (`"11h"` vs. `"23h"`):** Added `compute_capa_sla_snapshot` (`grc_service.py`), `sla_due_at`/`sla_remaining_seconds`/`sla_remaining_hours`/`sla_label` on `FindingRead`, and [sla-timer.ts](../../frontend/src/lib/sla-timer.ts) (`parseWatEndOfDayMs`, `computeWatDaysUntilDue`, `computeCapaSlaCountdown`) fixing UTC/rounding drift across `/findings` and `/dashboard`.
- **Verification:** Expanded `backend/tests/verify_account_presence_worktime.py` to `8/8` PASS alongside `verify_session_ttl_clamp.py` (`4/4`), `verify_session_turnstile_lock.py` (`7/7`), `py_compile`, `tsc --noEmit`, and `18/18` `next build` routes.

## [0.7.0] — 2026-11-24 (Auth Audio/Emails, `/settings`, Session Tracker, Admin Work-Time, Native PinUI `PresenceCards`, Attendance Log & Calendar)
### Added / Changed
- **Web Audio Cues & Sign-In / Sign-Up Email Alerts:** Added [sound-cues.ts](../../frontend/src/lib/sound-cues.ts) (ascending sign-in chime, sign-up confirmation chord, low-pass filtered descending marimba sign-out cadence rather than a harsh beep, and admin presence chime) synced with user preferences and transactional login/welcome emails (`dispatch_auth_activity_email`, `AUTH_SIGN_IN_EMAIL_DISPATCHED`, `AUTH_SIGN_UP_EMAIL_DISPATCHED`).
- **Account Settings, User Settings & Personal Session Tracker:** Added `PATCH /api/auth/me` (editable sanitized `full_name`, audio/email/banner flags, immutable `role`/`email`), `GET /api/auth/sessions`, `DELETE /api/auth/sessions/{id}` (`403` on cross-user), additive `users`/`user_sessions` columns, and [settings/page.tsx](../../frontend/src/app/(portal)/settings/page.tsx).
- **Admin Work-Time, Presence & Flow Consoles:** Added `POST /api/auth/presence/heartbeat` (`<= 90s` bounded accumulation), profile-only `GET /api/auth/account/work-time`, `GET /api/grc/admin/presence` (`AdminPresenceBadge.tsx`, native PinUI [PresenceCards.tsx](../../frontend/src/components/pinui/PresenceCards.tsx) on `/admin` & `/super-admin`, [AdminPresenceCornerBanner.tsx](../../frontend/src/components/presence/AdminPresenceCornerBanner.tsx)), private `GET /api/grc/admin/attendance` (`AdminAttendanceLogCard.tsx`), and monthly `GET /api/grc/admin/calendar` (`AdminWorkCalendar.tsx`).
- **Verification:** Added `backend/tests/verify_account_presence_worktime.py` (`6/6` pass) alongside `18/18` clean `next build` routes (`960520d`).

## [0.6.0] — 2026-11-23 (Turnstile Lock, Legal Compliance Pages, FAQ/Footer & Strict `0.2cm` Full-Width UX)
### Added / Changed
- **Cloudflare Turnstile Session Lock:** Enforced `20m` User / `30m` Admin step-up verification lock (`verified_at`, HTTP `423 Locked`, `POST /api/auth/session/resume`, and `SessionLockedGate.tsx`) inside non-sliding `24h` / `12h` caps (`ed9f099`), verified by `backend/tests/verify_session_turnstile_lock.py` (`7/7`).
- **Legal Notice Pages & Documentation:** Added NDPA-aligned legal docs (`docs/legal/`) and public `/privacy`, `/cookies`, `/terms` pages (`ba0952d`).
- **UX Conciseness & Strict `0.2cm` Margins:** Added contributor roster (`2025/GCR/12667`, `2025/GCR/12720`), tailored bottom FAQ (`RemediateHqFaqSection.tsx`), 4-column footer (`AssuranceDisclaimerFooter.tsx`), concise copy across all pages (`265d195`), and full-width `0.2cm` `.rhq-container` page margins (`16ec543`).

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
