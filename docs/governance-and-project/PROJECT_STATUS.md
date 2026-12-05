# Project Status — RemediateHQ

> **Category:** Governance & Project · **Repository:** `https://github.com/deaduramilade/Remediate-HQ` · **Active Branch:** `main`  
> **Phase:** Production Live on Railway (`https://remediatehq.tech`) · Full Security, Messaging, DSAR & Privacy Suite Complete  
> **Last Verified:** `2026-12-06` · **Target Deadline:** **December 15, 2026 at 11:59 PM WAT**

---

## 1. What Has Been Done (Completed & Verified Locally)

### Core Architecture, Security & Compliance Backend (`backend/`)
- **Step 1 — Foundation & Schema:** Initialized Next.js + FastAPI monorepo, hardened `.gitignore` (`.skills/`, `.env*`, `storage/private`, local DB/build artifacts ignored), clean `.env.example`, PostgreSQL 9-table DDL ([schema.sql](../../backend/app/db/schema.sql)), and SQLAlchemy ORM ([models/grc.py](../../backend/app/models/grc.py)).
- **Step 2 — Edge Security, Auth & Non-Sliding Sessions:** Implemented Cloudflare Turnstile verification (`TurnstileGate.tsx`), rate-limited (`5/15m`) hashed 6-digit Passwordless Email OTP (`3`-strike `401 -> 401 -> 403` lockout), Google & Microsoft OAuth 2.0 PKCE `S256` with CSRF state validation (`403`), and strict non-sliding `24h` User vs. `12h` Admin/Super-Admin `HttpOnly; SameSite=Lax` sessions with role-clamped TTL enforcement (`_effective_session_expiry`).
- **Step 3 — Closed-Loop GRC Workflows & PayBridge NG Seed:** Implemented workload auto-assignment, decoupled Evidence vs. Control Effectiveness state tracking (`15` NIST CSF 2.0 controls including `CTL-02`), multi-modal evidence intake with `https://` validation and immutable `v1..vn` retention (`25` entries including `EV-014` expired and `EV-019` `v1` rejected + `v2`), independent control testing (`11` tests), CAPA findings (`8` findings including overdue/reopened `FND-04`), server-side Segregation of Duties (`403 Forbidden`), and automated email triggers (Admin/Super-Admin intake alert, Owner designation + pinned task, Submitter closure solution email).
- **Step 4 — Reporting Parity, Audit Trail, Admin & Super-Admin:** Built single-source `/reports` (`100%` live-filter CSV/PDF parity, CWE-1236 formula neutralization, embedded non-certification disclaimer), `/audit-log` (immutable event trail including `403` `ATTACHMENT_ACCESS_DENIED`), `/admin` control CRUD & standard user management, `/super-admin` privilege promotion (auto-revoking existing `24h` sessions) & session kill-switch, and private storage RBAC isolation (`storage_service.py`).
- **Step 5 — Session Turnstile Lock (`20m` / `30m`), Legal Compliance, Bottom FAQ & Strict `0.2cm` Full-Width UI:**
  - Enforced `20m` Standard User / `30m` Admin Cloudflare Turnstile lock (`verified_at` column + HTTP `423 Locked` + `POST /api/auth/session/resume` + `SessionLockedGate.tsx`) without ever extending the `24h`/`12h` absolute cap (`ed9f099`).
  - Published NDPA-aligned legal baseline docs ([docs/legal/](../legal/)) and public Next.js routes (`/privacy`, `/cookies`, `/terms`) (`ba0952d`), plus tailored bottom FAQ (`RemediateHqFaqSection.tsx`) and 4-column quick-link/legal footer (`AssuranceDisclaimerFooter.tsx`).
  - Optimized UX copy across all pages for conciseness and enforced strict `0.2cm` full-width `.rhq-container` margins (`padding-inline: 0.2cm; max-width: none`) across public, `/login`, and portal pages (`265d195`, `16ec543`).
- **Step 6 — Auth Audio & Emails, `/settings`, Session Tracker, Admin Work-Time, Native PinUI `PresenceCards`, Corner Banner, Attendance Log & Calendar (`960520d`):**
  - **Web Audio Cues & Auth Emails:** Built [sound-cues.ts](../../frontend/src/lib/sound-cues.ts) (ascending sign-in chime, sign-up chord, soft low-pass descending marimba sign-out cadence that is not a flat buzzer beep, and subtle admin presence chime) plus transactional sign-in/sign-up email alerts (`dispatch_auth_activity_email`).
  - **Self-Service `/settings` & Session Tracker:** Added `PATCH /api/auth/me` (editable `full_name` with HTML/brace sanitization and strict `extra="forbid"` preventing role escalation), `GET /api/auth/sessions`, and `DELETE /api/auth/sessions/{session_id}` (owner-scoped with `403` cross-user isolation), backed by additive `users` & `user_sessions` columns and [settings/page.tsx](../../frontend/src/app/(portal)/settings/page.tsx).
  - **Admin Work-Time, Online Presence & Flow Tools:** Added activity-responsive work-time heartbeat (`POST /api/auth/presence/heartbeat` — `active_input` resets timer with `0s` credit on mouse/keyboard/scroll/touch, `static_tick` credits bounded `<= 90s` after 10s static debounce, and `away_flush`/`tab_close` flushes bounded `<= 300s` on `blur`/`visibilitychange`/`pagehide`/`beforeunload` with server wall-clock clamping and zero runaway clocks), caller-only `GET /api/auth/account/work-time` rendered strictly inside an admin's own `/settings` profile (`403` for non-admins; numeric hours stripped from calendar events on `/admin`/`/super-admin`), live Admin Online Presence Badges (`AdminPresenceBadge.tsx`), native PinUI [PresenceCards.tsx](../../frontend/src/components/pinui/PresenceCards.tsx) mounted on `/admin` & `/super-admin`, compact corner Admin Login/Logout Banner (`AdminPresenceCornerBanner.tsx`), private in-app Admin Attendance Log (`GET /api/grc/admin/attendance`, `AdminAttendanceLogCard.tsx`), and interactive Work & Deadline Calendar (`GET /api/grc/admin/calendar`, `AdminWorkCalendar.tsx`).
- **Step 7 — Activity-Responsive Work Timer & Findings/CAPA WAT SLA Countdown Fix:**
  - Refined `PortalSessionProvider.tsx`, `auth-client.ts`, `settings/page.tsx`, and `session_service.py` so rapid mouse/keyboard interaction resets the timer (`0s` credit) while static/away/hidden/tab-close transitions flush bounded intervals (`<= 90s` tick / `<= 300s` away/close cap), with a live timer-state pill shown exclusively inside `/settings` -> Account.
  - Added timezone-exact WAT (`UTC+1`, `23:59:59+01:00`) CAPA SLA calculations (`compute_capa_sla_snapshot` in `grc_service.py` + [sla-timer.ts](../../frontend/src/lib/sla-timer.ts)) with integer-floor hours so remaining hours (e.g. `11h left` / `11h 30m left`) render accurately without off-by-12h or UTC-drift errors across `/findings` and `/dashboard`.

- **Step 8 — Passwordless Email OTP + FIDO2/WebAuthn Passkeys (Google & Microsoft SSO Removed) & Railway Production Configs:**
  - Removed Google & Microsoft OAuth routes (`/api/auth/oauth/*`), service helpers, env placeholders, and `OAuthProviderButtons.tsx`.
  - Implemented full FIDO2/WebAuthn passkeys ([passkey_service.py](../../backend/app/services/passkey_service.py), `user_passkeys` table/ORM, `/api/auth/passkey/*` & `/api/auth/passkeys`, [webauthn-client.ts](../../frontend/src/lib/webauthn-client.ts), [PasskeyAuthPanel.tsx](../../frontend/src/components/auth/PasskeyAuthPanel.tsx), and Passkey enrollment/removal in `/settings`) with Passkey-first `/login`, mandatory post-signup passkey enrollment (`requires_passkey_enrollment` for new accounts; pre-seeded PayBridge NG personas exempt), multi-device enrollment/revocation, Email OTP forgotten/borrowed-device recovery (`is_otp_recovery`, temporary single-session vs. permanent passkey choice), immutable audit events (`PASSKEY_ENROLLED`, `PASSKEY_REVOKED`, `OTP_DEVICE_RECOVERY_LOGIN`), and security email alerts.
  - Hardened Railway deployment configs (`cryptography` in `requirements.txt`, `CORS_ORIGINS` + `CORS_ALLOWED_ORIGINS`, `NEXT_PUBLIC_API_URL` + `NEXT_PUBLIC_API_BASE_URL` with zero hardcoded localhost fallback in production mode).

- **Step 9 — Railway Cloud Deployment, Lost-Passkey Recovery Codes, Dual-Control Break-Glass, Compromise Lockdown & Production UI Polish (`2026-11-30`):**
  - Deferred GRC store seeding out of module import into FastAPI `lifespan` (`warmup_store_on_startup`) for resilient Railway Postgres cold starts.
  - Added runtime same-origin Next.js API proxy (`frontend/src/app/api/[...path]/route.ts`) preserving `HttpOnly; Secure; SameSite=Lax` cookies cleanly on both `*.up.railway.app` and `remediatehq.tech`.
  - Implemented **8 single-use cryptographic recovery codes** (`user_recovery_codes`, HMAC-SHA256 hashed at rest, auto-minted on first Passkey enrollment, burned on use), **Mandatory Layer-2 Recovery Verification Gate** (`RecoveryStepUpGate.tsx`, 5-strike auto-lockdown), **Dual-Control Super-Admin Break-Glass Approval** (15-minute single-use `RHQ-BG-...` vouchers, SoD enforced `403` on self-approval), **`RESTRICTED_RECOVERY` 2h cap & live Super-Admin Compromise Monitoring**, and **Hard Role-Tampering Compromise Lockdown** (`COMPROMISE_LOCKDOWN_ROLE_TAMPER`, immediate session revocation + independent Super-Admin unlock).
  - Removed all public demo persona pickers, `SessionRetentionCard` policy banner on `/login`, and dev sandbox bypass UI controls (`TurnstileGate`, `EmailOtpForm`); updated `/privacy`, `/terms`, and `/cookies` for `remediatehq.tech`.
  - Configured Resend as primary transactional email provider with Gmail SMTP (`smtp.gmail.com:587`, `STARTTLS`) built in on standby.

- **Step 10 — Custom Domain HTTPS (`remediatehq.tech`), Verified Resend Email, Native Platform Passkeys & Dark-Mode UI Polish (`2026-12-02`):**
  - Completed Namecheap DNS + valid SSL certificate on **`https://remediatehq.tech`** with HSTS & HTTPS redirect enforcement in `middleware.ts`.
  - Verified **`remediatehq.tech`** on Resend (`no-reply@remediatehq.tech` green) for live external email delivery to all users.
  - Switched FIDO2/WebAuthn passkey registration to **native platform authenticators** (`authenticatorAttachment: "platform"` — Windows Hello, Touch ID, Face ID, Android Biometrics), moved passkey enrollment & recovery codes into a centered modal, fixed dark-mode frosted sidebar Tailwind v3 opacity utilities, and refined `/login` copy (`Sign in` | `Sign Up & Account recovery`) + fixed Next.js 15 prefetch redirect loop with a 10-second auto-proceed timer (`c37d585`).
  - Switched default public self-signup role from `CONTROL_OWNER` to least-privilege **`USER`** (`9eef1a0`).
- **Step 11 — User Case Submission Portal (`/cases`), Tailored `USER` Dashboard, Anti-Spam `/messages` & Unified `@paybridge.ng` Alias Relay (`2026-12-02`):**
  - Built `/cases` ([cases/page.tsx](../../frontend/src/app/(portal)/cases/page.tsx)) + `GET /api/grc/cases/mine` + domain-based auto-routing and [StandardUserDashboard.tsx](../../frontend/src/components/dashboard/StandardUserDashboard.tsx) (`2e471cc`).
  - Built anti-spam `/messages` (`10/15m` rate limit, `60s` duplicate-burst block, role-scoped recipients, searchable name/email combobox, live sidebar unread badge) (`8045e2a`) and **Unified Contact Alias Linking & Email Relay** (`user_contact_aliases`, auto-detected `@paybridge.ng` ↔ real Outlook/Gmail name matches, unified inbox + email relay) (`a2b443c`).
- **Step 12 — Case-to-`/messages` Notifications, Admin Command Room + Auto Work Tracker, & Live Case Flashcards (`2026-12-03`):**
  - Wired all 7 GRC workflow notifications (intake, assignment, rejection, CAPA, verified closure, reopen) to deliver both to `/messages` (via unified alias relay) and real primary emails (`a4bc463`).
  - Built the **Admin Command Room** (`admin_room_messages`, live Admin chatroom, pinned operational notes, and 100% automated per-person work progress tracker) mounted on `/admin` and `/super-admin`, plus **Live Case & Deadline Flashcards** (`LiveCaseFlashcards.tsx`) at the top of `/dashboard` and the `USER` dashboard, and constrained `SessionLockedGate` to centered `max-w-md` proportions (`f67e67b`).
- **Step 13 — Mandatory Signed Data Use & Privacy Agreement (`v1.0`), 7-Day DSAR + Daily Reminders, DPO Authority & Verified Erasure (`2026-12-03`):**
  - Implemented `user_privacy_consents` + centered `PrivacyConsentModal` (`NDPA 2023 & GDPR v1.0`, 3 checkboxes + matching Full Name digital signature, API `403` upload gate until signed) and `/settings` Privacy & Data Rights hub (`PrivacyDataRightsPanel.tsx`) (`61a4209`).
  - Implemented `dsar_requests` with **7-day release window**, automated **daily collection reminders** (periodic FastAPI lifespan sweeper stopping automatically upon download), **designated DPO (`is_dpo`)** approval authority alongside `SUPER_ADMIN`, **read-only Admin DSAR queue** (`403` on release attempt), `.zip` bundle delivery via Resend/SMTP attachments + dedicated `/dsar` console & Dashboard banners (`92b96f5`), verified personal data deletion, and permanent account deletion with **cryptographic pseudonymization** + Last Super-Admin Guard.
- **Step 14 — Gap-Closure Items #1 & #2 (`2026-12-06`):**
  - **Item #1 — Self-Service Role Upgrade / GRC Access Requests (`2a5e329`):** Added `role_upgrade_requests`, `role_request_service.py`, `/settings` `RoleUpgradeRequestCard`, and `/admin` + `/super-admin` `RoleUpgradeQueueCard` with strict privilege-hierarchy guards, SoD (`403`), and automatic session revocation on approval.
  - **Item #2 — `/cases` Submitter Replacement Proof (`v2+`) & Submitter Attachment Download:** Added `CaseReplacementForm.tsx` inside the `/cases` slide-over drawer (base64 file upload up to 8 MB, notes, and `https://` link preserving `v1..vn` + reviewer comments), authenticated **Download** buttons for submitters' own attachments (`requested_by` / `submitted_by` authorized in `authorize_attachment_download`, unrelated users blocked `403` + `ATTACHMENT_ACCESS_DENIED`), mandatory privacy-consent enforcement on replacement uploads, `USER` ownership & post-acceptance (`409 Conflict`) guards, and hardened `review_evidence_item` to block standard `USER` roles outright (`403`).

### Latest Verified Checks (`2026-12-06`)
- `python -m py_compile` & full `from app.main import app` import (`exit code 0`).
- `app.db.seed --validate-only`: Verified `15` controls, `25` evidence items, `22` evidence versions, `8` findings, `11` control tests, `9` users, `4` audit logs, and mandatory edge cases `CTL-02`, `EV-014`, `EV-019`, `FND-04` (`exit code 0`).
- **Backend Regression Suites (8/8 Green — 50/50 Assertions Passing):**
  - `backend/tests/verify_case_replacement_and_downloads.py` (`7/7` PASS)
  - `backend/tests/verify_role_upgrade_requests.py` (`6/6` PASS)
  - `backend/tests/verify_privacy_dsar_and_dpo.py` (`6/6` PASS)
  - `backend/tests/verify_messages_aliases_and_admin_room.py` (`5/5` PASS)
  - `backend/tests/verify_recovery_and_lockdown.py` (`5/5` PASS)
  - `backend/tests/verify_session_ttl_clamp.py` (`4/4` PASS)
  - `backend/tests/verify_session_turnstile_lock.py` (`7/7` PASS)
  - `backend/tests/verify_account_presence_worktime.py` (`10/10` PASS)
- **Frontend Verification:** `npx tsc --noEmit` (`exit code 0`) and `npm --prefix frontend run build` (`21/21` routes incl. `/cases`, `/dsar`, `/messages`, and runtime `ƒ /api/[...path]`, `exit code 0`).

---

## 2. What Is Partially Done (Wired in Code, Pending Live External Credentials)

| Track | Implemented Scope | What Remains for Live Completion |
| :--- | :--- | :--- |
| **PostgreSQL Persistence** | SQLAlchemy 2.0 ORM, portable `Uuid` columns, additive `users`/`user_sessions` column upgrades, strict `DATABASE_URL` validation, and `--strict` idempotent seed verified cleanly on schema/code. | `DATABASE_URL` is currently unset locally; execute `PYTHONPATH=backend python -m app.db.seed --strict` twice against live PostgreSQL + revoke audit-log `UPDATE`/`DELETE`. |
| **Cloudflare Turnstile & OAuth SSO** | `TurnstileGate.tsx`, `SessionLockedGate.tsx`, fail-closed Turnstile verification, and Google/Microsoft OAuth 2.0 PKCE `S256` flows (`503` guard when unset). | Live end-to-end callback verification requires real Turnstile site/secret keys and Google/Microsoft OAuth app credentials in `.env`. |
| **Transactional Email Alerts** | Auth sign-in/sign-up alerts + GRC lifecycle notifications (`NEW_CASE_ASSIGNED` through `CASE_COMPLETED_WITH_SOLUTION`) queue safely as `queued_sandbox` in local dev. | Live inbox delivery requires provisioning `RESEND_API_KEY` or SMTP credentials in deployed environment variables. |
| **Private Object Storage (S3 / R2)** | `storage_service.py` enforces path sanitization, MIME/extension checks, size limits (`413`), SHA-256 digests, HMAC URLs, and RBAC `403` guards locally. | Live S3/R2 bucket read/write verification awaits production storage credentials and bucket bindings. |
| **Browser Visual QA** | Production build (`18/18` routes) and strict `0.2cm` layout code complete and dev servers live locally (`:3000`, `:8000`). | Manual or Playwright/Chrome DevTools browser walkthrough of `/settings`, audio cues, `PresenceCards`, corner banner, attendance log, and calendar across desktop/mobile viewports (Chrome DevTools MCP was unavailable during this run). |

---

## 3. What Is Next to Do (Team & December 15, 2026 Submission Roadmap)

1. **Provision Live `.env` & Seed External PostgreSQL:** Populate untracked `.env`, `backend/.env`, and `frontend/.env.local` with real PostgreSQL, Turnstile, Resend/SMTP, OAuth, and S3/R2 secrets, run `PYTHONPATH=backend python -m app.db.seed --strict` twice (confirming `0` duplicates), and execute `REVOKE UPDATE, DELETE ON audit_logs FROM app_user;`.
2. **Manual / Staging Browser & Viewport QA:** Verify Web Audio chimes/cadences, display name updates, personal session revocation, profile-only work hours, PinUI `PresenceCards`, corner admin login/logout banners, Attendance Log, and Work/Deadline Calendar across Dark & Light themes and merge `feat/session-turnstile-lock` when approved.
3. **Assemble Final PDF Report & Slide Deck:** Compile the final GRC208 PDF report (using the `223`-word executive abstract and checklist in [CAPSTONE_SUBMISSION_READINESS.md](./CAPSTONE_SUBMISSION_READINESS.md)), render the 11-slide defense deck, and record final Group 2 contributor sign-offs.
4. **Record Walkthrough Video & Submit to E-Campus:** Record the 8–12 minute live walkthrough covering Scenarios 1–10 against the running app and upload the final package before **December 15, 2026 at 11:59 PM WAT**.
