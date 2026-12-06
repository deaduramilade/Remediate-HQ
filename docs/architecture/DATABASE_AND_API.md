# Database Schema, Seed Requirements & API Contract — RemediateHQ

> **Category:** Architecture & Design · **Repository:** `https://github.com/deaduramilade/Remediate-HQ`  
> **Artifacts:** [schema.sql](../../backend/app/db/schema.sql) · [models/grc.py](../../backend/app/models/grc.py) · [schemas/grc.py](../../backend/app/schemas/grc.py) · [seed.py](../../backend/app/db/seed.py)

## 1. Core Relational Schema (16 Tables)

1. **`users`** — Accounts (`USER`, `CONTROL_OWNER`, `EVIDENCE_REVIEWER`, `READ_ONLY_AUDITOR`, `ADMIN`, `SUPER_ADMIN`), `domain_specialty`, `is_active`, `is_dpo`, `is_deleted`, `privacy_consent_version`, `privacy_consent_signed_at`, compromise/break-glass columns, and self-service preference booleans (`sound_enabled`, `email_login_alerts`, `email_task_alerts`, `admin_presence_banners`).
2. **`user_sessions`** — Non-sliding `expires_at` (`+24h` standard vs. `+12h` privileged), Turnstile checkpoint `verified_at` (`20m` User / `30m` Admin lock window), `token_hash` (`SHA-256`), `auth_provider`, `revoked_at`, recovery step-up flags, and telemetry (`last_seen_at`, `current_route`, `current_activity`, `worked_seconds`, `client_ip`, `user_agent`).
3. **`otp_tokens`** — 6-digit OTPs stored as `HMAC-SHA256(pepper, email:otp)` with `10m` TTL, `attempts` (3-strike lockout), and `used_at` single-use guard.
4. **`user_passkeys`** — Native platform FIDO2/WebAuthn public keys (ES256/RS256), `credential_id`, `sign_count` clone protection, and device labels.
5. **`user_recovery_codes`** — 8 single-use high-entropy recovery codes stored strictly as salted HMAC-SHA256 digests (`used_at` single-use burn).
6. **`internal_messages`** — Anti-spam rate-limited (`10/15m`, `60s` duplicate-burst) authenticated internal messages & automated case/DSAR alerts.
7. **`user_contact_aliases`** — Links fictitious `@paybridge.ng` persona addresses to real Outlook/Gmail user accounts for unified `/messages` & email relay.
8. **`admin_room_messages`** — Admin & Super-Admin Command Room chat messages, shift handoffs, and pinned operational notes.
9. **`user_privacy_consents`** — Immutable NDPA 2023 & GDPR digital consent receipts (`agreement_version`, `signed_name`, `ip_hash`, `user_agent`, `signed_at`).
10. **`dsar_requests`** — Verified Data Export & Erasure requests tracking 7-day `release_expires_at`, `approved_by_id` (`SUPER_ADMIN` or `DPO`), `downloaded_at`, `reminder_count`, and `last_reminder_at`.
11. **`controls`** — Controls (`CTL-01`..`CTL-15+`) with NIST CSF 2.0 codes, regulatory references, and decoupled `evidence_status` & `effectiveness_status`.
12. **`evidence_items`** — Requests, user-submitted `/cases`, and submissions across `Requested`, `Submitted`, `Under Review`, `Accepted`, `Rejected`, `Expired` plus `due_date`, `expiry_date`, `current_version`.
13. **`evidence_versions`** — Append-only submission versions (`v1`, `v2`, ...) storing `entry_notes`, `external_link`, `storage_key`, `original_filename`, `review_decision`, `reviewer_id`, and `reviewer_comment`.
14. **`control_tests`** — Independent operating effectiveness test records (`test_procedure`, `sample_examined`, `expected_result`, `actual_result`, `conclusion`).
15. **`findings`** — Audit findings & CAPA tracking (`Open`, `Remediation Submitted`, `Closed`, `Reopened`), remediation proof, `verified_by`, `reopen_reason`, `closed_at`.
16. **`audit_logs`** — Immutable event trail (`REVOKE UPDATE, DELETE ON audit_logs FROM app_user;`) recording governance, workflow transitions, privacy/DSAR actions, report exports, and `ATTACHMENT_ACCESS_DENIED`.

---

## 2. Database Engine, Validation & Idempotent Seeding

* [session.py](../../backend/app/db/session.py): `validate_database_url` strictly rejects blank values, `.env.example` placeholder markers (`placeholder`, `changeme`, `replace_with`, `<`, `>`), and invalid URL schemes (allowing `sqlite://` only in test contexts and requiring `postgresql://`, `postgresql+psycopg://`, or `postgresql+psycopg2://` otherwise).
* [seed.py](../../backend/app/db/seed.py): Validates dataset invariants (`--validate-only`), skips gracefully in non-strict dev mode when `DATABASE_URL` uses placeholders, fails loudly under `--strict`, and idempotently inserts missing records so repeated runs insert `0` duplicates.
* [grc_service.py](../../backend/app/services/grc_service.py): Automatically connects to PostgreSQL when `has_configured_database_url()` is true, auto-seeds an empty database once, hydrates reads directly from SQL, and persists all mutations and `AuditLog` entries transactionally (falling back cleanly to `_grc_store` in local keyless development).

---

## 3. Mandatory GRC208 PayBridge NG Seed Baseline

| Requirement | Seed Record / Volume | Expected Invariant |
| :--- | :--- | :--- |
| Security Controls | `15` controls (`CTL-01`..`CTL-15`) | Mapped to NIST CSF 2.0 across 5 Nigerian FinTech domains |
| Evidence Entries | `25` items (`EV-001`..`EV-025`) | Covers `Requested`, `Submitted`, `Under Review`, `Accepted`, `Rejected`, `Expired` |
| Audit Findings | `8` findings (`FND-01`..`FND-08`) | Covers `Open`, `Remediation Submitted`, `Closed`, `Reopened` |
| Expired Evidence | `EV-014` | Status `Expired` with past `expiry_date` flagged on dashboard KPIs |
| Rejected + Replaced History | `EV-019` | `v1` retained with `Rejected` + mandatory comment beneath `v2` replacement |
| Accepted Evidence vs. Untested Control | `CTL-02` | `evidence_status = Accepted` while `effectiveness_status = Not Assessed` |
| Overdue & Reopened CAPA | `FND-04` | Past `due_date`, `status = Reopened`, non-empty `reopen_reason` |

---

## 4. FastAPI HTTP API Reference ([main.py](../../backend/app/main.py))

* **Base Dev Origin:** `http://127.0.0.1:8000` (Swagger OpenAPI docs in development at `/docs`; disabled outside `development`).
* **Public Endpoints:** `GET /api/health` reports non-sensitive platform & tenant status.
* **Protected Endpoints:** Every `/api/grc/*` endpoint enforces an active non-sliding `rhq_session` cookie or Bearer token (`401 Unauthorized` when missing/expired/revoked) and a non-locked Turnstile window (`423 Locked` when `20m` User / `30m` Admin check has elapsed).

### Authentication, Account Settings, Session Tracker & Telemetry (`/api/auth/*` & `/auth/*`)
| Method & Path | Access | Behavior & Guarantees |
| :--- | :--- | :--- |
| `POST /api/auth/otp/request` | Public + Turnstile | Verifies `turnstile_token`, enforces `5/15m` IP & email rate limit (`429`), generates 6-digit OTP (`10m` TTL), dispatches via Resend/SMTP. |
| `POST /api/auth/otp/verify` | Public | Constant-time hash verification, `3`-strike lockout (`403`), single-use invalidation (`401`), records IP/device, flags `requires_passkey_enrollment=true` for newly created non-seed accounts, detects returning-user recovery (`is_otp_recovery=true` + `OTP_DEVICE_RECOVERY_LOGIN` audit + security email when passkeys exist), sets `24h` User / `12h` Admin `HttpOnly; SameSite=Lax` cookie (`Secure` in non-dev). |
| `GET /api/auth/passkeys` | Authenticated | Lists FIDO2/WebAuthn passkeys registered exclusively to `session.user.id`. |
| `POST /api/auth/passkey/register/options` | Authenticated | Issues a single-use 5m WebAuthn registration challenge (`WEBAUTHN_RP_ID`, ES256/RS256). |
| `POST /api/auth/passkey/register/verify` | Authenticated | Validates `clientDataJSON`, allowed origin, RP ID hash, and CBOR `attestationObject`, binds COSE public key to `session.user.id`, clears `requires_passkey_enrollment`, logs `PASSKEY_ENROLLED`, and dispatches security email alert. |
| `DELETE /api/auth/passkeys/{passkey_id}` | Authenticated | Revokes one of the caller's own passkeys (`403 Forbidden` on peer passkeys), re-enables `requires_passkey_enrollment` if zero passkeys remain for non-seed users, logs `PASSKEY_REVOKED`, and dispatches security email alert. |
| `POST /api/auth/passkey/login/options` | Public + Turnstile | Verifies `turnstile_token` and returns a single-use WebAuthn assertion challenge (supports optional email scoping or discoverable passkeys). |
| `POST /api/auth/passkey/login/verify` | Public | Verifies ES256/RS256 assertion signature, RP ID hash, origin, and monotonic `sign_count` (`403` on clone anomaly), issues strict `24h`/`12h` non-sliding `HttpOnly` cookie, and dispatches sign-in email. |
| `GET /api/auth/session` | Authenticated | Returns active `SessionInfoResponse` (`user`, `ttl_policy_hours`, `remaining_seconds`, `lock_policy_minutes`, `lock_remaining_seconds`, `is_locked`, `is_non_sliding=true`). |
| `POST /api/auth/session/resume` | Authenticated (incl. Locked) | Validates fresh `turnstile_token` and resets `verified_at = now` for this session without extending `expires_at` (`401` on expired/revoked). |
| `POST /api/auth/logout` | Authenticated | Credits final bounded admin work delta, revokes server session (`revoked_at`), logs `AUTH_SESSION_LOGOUT`, and expires `rhq_session` cookie (`Max-Age=0`). |
| `PATCH /api/auth/me` | Authenticated | Self-service update of sanitized `full_name`, `sound_enabled`, `email_login_alerts`, `email_task_alerts`, `admin_presence_banners` (`extra="forbid"`, role/email immutable), writes `ACCOUNT_SETTINGS_UPDATED` audit entry. |
| `GET /api/auth/sessions` | Authenticated | Returns caller's own active, locked, and revoked login sessions (`UserSessionSummaryRead`, device summary, IP, route, TTL, lock window). |
| `DELETE /api/auth/sessions/{session_id}` | Authenticated | Revokes one of the caller's own sessions (`403 Forbidden` on other users' sessions; clears cookie if revoking current session). |
| `POST /api/auth/presence/heartbeat` | Authenticated | Updates `last_seen_at`, sanitized `current_route` & `current_activity`, and applies activity-responsive work-time accounting for `ADMIN`/`SUPER_ADMIN` sessions (`active_input` = `0s` reset, `static_tick` <= `90s`, `away_flush`/`tab_close` <= `300s`, server wall-clock clamped). |
| `GET /api/auth/account/work-time` | `ADMIN` / `SUPER_ADMIN` | Returns caller's private work-time metrics (`current_session_seconds`, `today_hours`, `last_7_days_hours`, `total_hours`, `daily_hours`); strictly isolated to `session.user.id` (`403` for standard roles). |

### Compliance Workflow & Governance Endpoints (`/api/grc/*`)
* **Dashboard & Directory:** `GET /api/grc/dashboard` (filters `owner_id`, `assessment_period`, `status`; returns KPIs, pinned **"Newest Assigned Task & Deadline"**, filtered records, notifications, audit log slice); `GET /api/grc/users`.
* **Controls Library:** `GET /api/grc/controls`, `POST /api/grc/controls` (`ADMIN`/`SUPER_ADMIN`/`EVIDENCE_REVIEWER`), `PUT /api/grc/controls/{control_id}` (`ADMIN`/`SUPER_ADMIN` metadata edit — never alters `effectiveness_status`).
* **Evidence Intake, Versions & Protected Downloads:**
  * `GET /api/grc/evidence`, `POST /api/grc/intake` (multi-modal intake + auto-assignment + Admin/Owner alerts), `PATCH /api/grc/intake/{evidence_id}/assign` (`ADMIN_OWNER_OVERRIDE`).
  * `POST /api/grc/evidence/{evidence_id}/submissions` (appends `v(n+1)` preserving `v1..vn` + reviewer comments; requires signed privacy agreement; standard `USER` restricted to own unaccepted cases -> `403` on other users' cases, `409` on `Accepted` cases), `POST /api/grc/evidence/{evidence_id}/review` (blocks `USER` & `READ_ONLY_AUDITOR` `403`, blocks self-approval `403`, requires `reviewer_comment` on rejection `400`, never marks control `Effective`).
  * `GET /api/grc/evidence/{evidence_id}/versions/{version_number}/download` (RBAC + owner/submitter check -> signed URL & SHA-256 digest, or `403` + `ATTACHMENT_ACCESS_DENIED`).
  * `GET /api/grc/evidence/{evidence_id}/versions/{version_number}/artifact` (streams protected binary bytes for authorized GRC roles, task owners, or original case submitters with `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`, or `403` + `ATTACHMENT_ACCESS_DENIED`).
* **Testing, CAPA, Reports & Consoles:**
  * `GET/POST /api/grc/testing` (independent testing; blocks owner self-testing `403`).
  * `GET/POST /api/grc/findings`, `POST /api/grc/findings/{id}/remediate`, `/verify` (triggers `CASE_COMPLETED_WITH_SOLUTION` email to `raised_by`), `/reopen` (blocks owner self-closure/reopen `403`).
  * `GET /api/grc/reports/export?type=evidence_index|assurance_report&format=csv|pdf` (CWE-1236-safe CSV or `%PDF-1.4` matching live filtered dashboard totals + non-certification disclaimer), `POST /api/grc/reports/email` (emails live-filtered CSV/PDF as binary attachment; `403` for `USER` or non-admin cross-recipient sends, `400` anti-relay on unregistered emails, `5/15m` `429` rate limit, `REPORT_EMAILED` audit log).
  * `GET /api/grc/audit-logs`, `GET /api/grc/notifications?limit=40` (role-scoped: oversight roles see org-wide alerts; `USER` & `CONTROL_OWNER` see only own/alias-linked alerts with third-party recipients redacted for `USER`), `POST /api/grc/admin/users` (standard roles only; `403` on Admin/Super-Admin targets).
  * `PATCH /api/grc/super-admin/users/{id}/role` (`SUPER_ADMIN` only; revokes prior 24h sessions), `GET/DELETE /api/grc/super-admin/sessions/{id}`, `GET /api/grc/super-admin/governance`, `GET /api/grc/super-admin/compromise-monitoring` (includes `pending_breakglass_requests`, `monitored_recovery_sessions`, and `locked_accounts`), `POST /api/grc/super-admin/users/{id}/recovery-breakglass?send_email=true`, `POST /api/grc/super-admin/breakglass-requests/{id}/decide` (strict SoD `403`, 1-click voucher email or reasoned rejection).
* **Admin Collaboration, Attendance & Calendar (`ADMIN` / `SUPER_ADMIN` -> `403` for Standard Users):**
  * `GET /api/grc/admin/presence`: Online/locked/offline presence badges, active module routes, 70-cell activity heatmap, live movement flow, and 15m login/logout banner feed (strictly excludes private work hours).
  * `GET /api/grc/admin/attendance`: Private login/logout attendance ledger, session worked duration, device summary, and key actions executed per session for `session.user.id` only.
  * `GET /api/grc/admin/calendar?year=YYYY&month=M`: Monthly Work & Deadline Calendar combining caller's own work-hour days with live evidence due/expiry dates, CAPA due dates, and assurance milestones.
* **User Case Portal, Internal Messaging, Contact Alias Relay & Admin Command Room:**
  * `GET /api/grc/cases/mine`: Lists intake cases submitted exclusively by `session.user.id` (powers `/cases` and the `USER` dashboard).
  * `GET/POST /api/grc/messages`, `PATCH /api/grc/messages/{message_id}/read`: Anti-spam rate-limited (`10/15m`, `60s` duplicate-burst) internal inbox/sent messaging supporting flexible `recipient_id` or `recipient_query` (name/email/alias) with automatic Resend email notifications.
  * `GET/POST/DELETE /api/grc/admin/contact-aliases` (`ADMIN`/`SUPER_ADMIN`): Links fictitious `@paybridge.ng` addresses to real Outlook/Gmail accounts and surfaces auto-detected exact name matches.
  * `GET /api/grc/admin/room`, `POST /api/grc/admin/room/messages`, `PATCH /api/grc/admin/room/messages/{id}/pin` (`ADMIN`/`SUPER_ADMIN`): Live Admin chatroom, pinned operational notes, and automated per-person work progress tracker.
* **NDPA 2023 & GDPR Privacy Consent, 7-Day DSAR Queue, DPO Authority & Verified Erasure:**
  * `GET /api/grc/privacy/overview`, `POST /api/grc/privacy/consent`, `GET /api/grc/privacy/consent/receipt.pdf`: Digital signature & JSON / printable `%PDF-1.4` receipt retrieval (with SHA-256 verification digest, `nosniff`, `no-store`) for the Data Use & Privacy Agreement (`v1.0`).
  * `POST /api/grc/privacy/dsar/export`, `GET /api/grc/privacy/dsar/{id}/download`: Verified DSAR export request (immediately alerts all `SUPER_ADMIN`s & `DPO`s) and authenticated 7-day download (marks collected & stops daily reminders).
  * `POST /api/grc/privacy/delete-data`, `POST /api/grc/privacy/delete-account`: Verified personal data erasure and permanent pseudonymized account deletion (enforcing Last Super-Admin Guard).
  * `GET /api/grc/admin/dsar` (`ADMIN` read-only; `SUPER_ADMIN` & `DPO` actionable), `POST /api/grc/admin/dsar/{id}/decide` (`SUPER_ADMIN` or `is_dpo` only -> `403` for non-DPO Admins), `PATCH /api/grc/super-admin/users/{id}/dpo` (`SUPER_ADMIN` only).
