# Security, Cloudflare & Session Hardening Specification — RemediateHQ

> **Category:** Security & Compliance · **Repository:** `https://github.com/deaduramilade/Remediate-HQ`  
> **Scope:** GRC208 Capstone (Group 2) · Fictitious Nigerian FinTech (**PayBridge NG**)

## 1. Cloudflare Edge & Bot Defense

1. **Reverse Proxy & WAF:** In staging and production, all ingress routes through Cloudflare proxy with OWASP Managed Rules and strict HTTPS TLS termination.
2. **Cloudflare Turnstile Gate (`TurnstileGate.tsx` & `verify_turnstile_token`):**
   * The `/login` route embeds the Cloudflare Turnstile widget (`NEXT_PUBLIC_CLOUDFLARE_TURNSTILE_SITE_KEY`) before triggering Passwordless Email OTP requests or FIDO2/WebAuthn Passkey sign-in challenges.
   * In local development (`ENVIRONMENT=development`), a non-secret dev sandbox banner activates only when real Turnstile keys are unconfigured; non-development deployments fail closed (`400`/`503`) unless live Turnstile verification passes.
3. **Brute-Force & OTP Rate Limiting:**
   * `POST /api/auth/otp/request`: Max **5 requests per 15 minutes** per IP address and per normalized target email (`429 Too Many Requests`).
   * `POST /api/auth/otp/verify`: **10-minute OTP expiration** (`OTP_TTL_MINUTES`), single-use consumption (`used_at`), and strict **3-strike lockout** (`401 -> 401 -> 403 Locked`).

---

## 2. Passwordless Email OTP & FIDO2 / WebAuthn Passkeys

* **Passwordless Email OTP:** Generates a cryptographically random 6-digit passcode via Python `secrets`, hashes it as `HMAC-SHA256(OTP_PEPPER_SECRET, email:otp)`, dispatches it via Resend API or SMTP, and clears it upon first successful verification.
* **FIDO2 / WebAuthn Passkeys (`passkey_service.py`):** First-party hardware and platform authenticators (Touch ID, Windows Hello, security keys) replace Google & Microsoft OAuth to eliminate third-party IdP supply-chain blast radius and phishing risk. Uses ES256 (P-256) and RS256 public-key verification via Python `cryptography`, single-use 5-minute challenges, environment-driven `WEBAUTHN_RP_ID` and `WEBAUTHN_ALLOWED_ORIGINS` validation (no wildcard or localhost in production), `UP`/`AT` flags, monotonic `sign_count` clone detection (`403`), and owner-only passkey management (`403` on peer deletion).
* **Mandatory Post-Signup Enrollment, Multi-Device & Forgotten-Device Recovery:** Newly registered Email OTP accounts are flagged `requires_passkey_enrollment = True` (pre-seeded PayBridge NG demo personas stay exempt) and guided straight to `/settings` until at least one passkey is bound (`PASSKEY_ENROLLED` audit log + security email alert). Users can bind multiple named devices (e.g., laptop + phone) and revoke lost keys individually (`PASSKEY_REVOKED` + security email; revoking the final passkey re-enables enrollment). Returning users signing in via Email OTP on a forgotten/borrowed device trigger `OTP_DEVICE_RECOVERY_LOGIN` + a security recovery email and may either enroll a new permanent passkey or continue temporary single-session access without binding a passkey to a shared computer.
* **Sign-In / Sign-Up Activity Emails:** OTP verify and Passkey sign-in flows detect first-time `sign_up` vs. returning `sign_in` (`dispatch_auth_activity_email`), dispatch welcome/login security emails (respecting `email_login_alerts` for returning sign-ins), and log `AUTH_SIGN_UP_EMAIL_DISPATCHED` / `AUTH_SIGN_IN_EMAIL_DISPATCHED`.

---

## 3. Strict Non-Sliding Session Retention & Cloudflare Turnstile Lock Policy

Sessions are tracked server-side in `user_sessions` (SHA-256 token hash + `verified_at` Turnstile checkpoint timestamp) and delivered via **`HttpOnly; SameSite=Lax`** cookies (`Secure` enforced whenever `ENVIRONMENT != "development"`).

* **Standard Users (`CONTROL_OWNER`, `EVIDENCE_REVIEWER`, `READ_ONLY_AUDITOR`):**
  * **Active Lock Window:** **20 minutes** from sign-in or the last Turnstile verification (`USER_SESSION_LOCK_MINUTES=20`). Once elapsed, protected GRC endpoints return **`423 Locked`** until the same session completes `POST /api/auth/session/resume` with a fresh Cloudflare Turnstile token.
  * **Absolute Non-Sliding Cap:** `expires_at = created_at + 24 hours` (unconditional `401` expiry; resuming never extends `expires_at`).
* **Admins & Super-Admins (`ADMIN`, `SUPER_ADMIN`):**
  * **Active Lock Window:** **30 minutes** from sign-in or the last Turnstile verification (`ADMIN_SESSION_LOCK_MINUTES=30`), returning **`423 Locked`** until resumed via Cloudflare Turnstile.
  * **Absolute Non-Sliding Cap:** `expires_at = created_at + 12 hours` (strict non-sliding cap; resuming never extends `expires_at`).
* **Automatic Elevation Revocation:** Promoting any user via `/super-admin` (`PATCH /api/grc/super-admin/users/{id}/role`) calls `revoke_all_user_sessions`, invalidating active 24h tokens immediately so the user re-authenticates under the 12h / 30m policy. Revoked or expired sessions return `401` and cannot be resumed.

---

## 4. Application-Layer Security Controls

* **Server-Side Segregation of Duties (`403 Forbidden`):**
  * Evidence Review: `session.user.id == evidence.owner_id -> 403`
  * Effectiveness Testing: `session.user.id == control.owner_id -> 403`
  * Finding Verification / Reopening: `session.user.id == finding.owner_id -> 403`
* **Protected Evidence Attachments (`storage_service.py`):**
  * Filenames are traversal-stripped (`sanitize_attachment_filename`), restricted to safe document/image extensions (`.pdf`, `.png`, `.jpg`, `.jpeg`, `.csv`, `.txt`, `.log`, `.json`, `.docx`, `.xlsx`), MIME-checked against executables/HTML/SVG (`400`), and bounded by `MAX_UPLOAD_SIZE_MB` (`413`).
  * Downloads verify `EVIDENCE_REVIEWER`, `READ_ONLY_AUDITOR`, `ADMIN`, `SUPER_ADMIN`, or assigned `owner_id`—blocking unauthorized attempts with `403` and writing `ATTACHMENT_ACCESS_DENIED` to `audit_logs`.
* **External Link & CSV Export Safety:**
  * Evidence links enforce `https://` protocol validation (`400` on `javascript:`, `data:`, `http://`).
  * CSV exports neutralize spreadsheet formula triggers (`=`, `+`, `-`, `@`, `\t`, `\r` — CWE-1236).
  * `POST /api/grc/reports/email` blocks standard `USER` accounts (`403`), restricts non-admin GRC roles to emailing their own verified address (`403`), blocks unregistered external addresses (`400` anti-relay), enforces `5/15m` rate limiting (`429`), sanitizes optional notes, and logs `REPORT_EMAILED`.
* **Self-Service Account Updates, Personal Sessions & Admin Telemetry Isolation:**
  * `PATCH /api/auth/me` uses Pydantic `extra="forbid"` so `role`, `email`, and `is_active` cannot be injected; display names (`full_name`) strip non-printable control characters and reject `<`, `>`, `{`, `}`.
  * `DELETE /api/auth/sessions/{session_id}` strictly enforces `target.user_id == caller.user.id` (`403 Forbidden` on cross-user session IDs).
  * `GET /api/auth/account/work-time` and `GET /api/grc/admin/attendance` enforce `require_roles("ADMIN", "SUPER_ADMIN")` (`403` for standard roles), apply activity-responsive server-clamped accounting (`active_input` = `0s` reset, `static_tick` <= `90s`, `away_flush`/`tab_close` <= `300s`), and scope metrics strictly to `session.user.id`. `GET /api/grc/admin/presence` and `GET /api/grc/admin/calendar` never leak numeric work hours outside `/settings` -> Account.

---

## 5. Lost-Passkey Recovery, Dual-Control Break-Glass & Compromise Lockdown
- **Single-Use Cryptographic Recovery Codes (`user_recovery_codes`):** Enrolling a user's first FIDO2 Passkey automatically generates **8 single-use high-entropy recovery codes** (`RHQ-XXXX-XXXX-XXXX-XXXX`), shown once for offline storage and persisted strictly as salted HMAC-SHA256 digests.
- **Mandatory Layer-2 Verification Gate (`RESTRICTED_RECOVERY`):** If any passkey-protected account signs in via Email OTP, the session is capped at **2 hours max**, held at HTTP `423 Locked` (`X-RHQ-Session-State: recovery_step_up_required`) until a valid recovery code or break-glass voucher + Turnstile check passes, and immediately alerts both the account owner and all `SUPER_ADMIN`s via email with WAT timestamp, IP, and device metadata. Five failed attempts trigger automatic account lockdown.
- **Dual-Control Super-Admin Break-Glass Queue (`break_glass_requests`):** Users who lose both their Passkey and offline recovery codes submit a queued request (duplicate requests blocked `409`, optional note sanitized) from `RecoveryStepUpGate`. An **independent `SUPER_ADMIN`** (strict SoD: `403 Forbidden` on self-approval, blocked in `RESTRICTED_RECOVERY` mode) reviews the live queue in `/super-admin` to either **Approve & Email Voucher** in 1 click (mints a 15-minute single-use `RHQ-BG-...` voucher stored only as HMAC-SHA256 hash, emails it directly to the requester, and never logs plaintext codes in `audit_logs`) or **Reject** with a mandatory written reason (`400` if omitted).
- **Automatic Role-Tampering Compromise Lockdown:** Role-management controls are hidden in the UI during `RESTRICTED_RECOVERY` mode. If the backend role-update endpoint (`PATCH /api/grc/super-admin/users/{user_id}/role`) is ever called during a monitored recovery session, it immediately returns `403 Forbidden`, sets `users.compromise_locked = true`, revokes all active sessions, logs `COMPROMISE_LOCKDOWN_ROLE_TAMPER`, emails all `SUPER_ADMIN`s, and requires an **independent `SUPER_ADMIN`** (SoD enforced) to unlock the account.
- **Zero Public Demo / Dev Bypass UI:** Production builds expose zero demo persona pickers, zero dev OTP previews, and zero clickable Turnstile bypasses. New sign-ups are strictly provisioned with least-privilege **`USER`** access (Dashboard, Cases, Messages, and Settings only) until promoted by an Admin or Super-Admin.

---

## 6. NDPA 2023 & GDPR Data Use Agreement, 7-Day DSAR Release, DPO Authority & Verified Erasure

- **Mandatory Signed Data Use & Privacy Agreement (`user_privacy_consents`):** Every non-seeded user must digitally sign Agreement `v1.0` (3 explicit acknowledgements + matching Full Name signature) before submitting cases or uploading replacement evidence (`403 Forbidden` enforced at API level). Immutable caller-only receipts (`version`, `signed_name`, `signed_at`, `SHA256` digest) are downloadable anytime in `/settings` as both formatted `.pdf` (`GET /api/grc/privacy/consent/receipt.pdf`) and `.json`.
- **Submitter Case Ownership, Notification Scoping & Attachment Isolation:** Standard `USER` accounts can download their own submitted attachments (`requested_by` / `submitted_by`) and append `v(n+1)` replacement proof strictly on their own unaccepted cases (`403 Forbidden` + `ATTACHMENT_ACCESS_DENIED` on other users' files, `409 Conflict` on already `Accepted` cases, and `403 Forbidden` on evidence review endpoints). `GET /api/grc/notifications` strictly scopes `USER` and `CONTROL_OWNER` callers to their own (and alias-linked) alerts and redacts third-party recipient emails for standard `USER`s. All internal GRC read/export/workflow routes (`/dashboard`, `/users`, `/controls`, `/evidence`, `/testing`, `/findings`, `/audit-logs`, `/reports/export`) enforce `require_roles(*GRC_STAFF_ROLES)` (`403` for `USER`).
- **Edge, Proxy & Production Hardening:** Global Next.js security headers enforce `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and WebAuthn-safe `Permissions-Policy`. The `/api/[...path]` proxy strictly allowlists `auth`, `grc`, and `health` namespaces and blocks decoded path traversal (`..`, `/`, `\`, `@`, control chars). Production FastAPI disables `/docs`, `/redoc`, and `/openapi.json`, masks internal `500` error details, narrows CORS `allow_headers`, validates client IPs (`CF-Connecting-IP` / `X-Real-IP` / rightmost `X-Forwarded-For`), and enforces `20/15m` IP burst rate limiting on passkey login options.
- **Super-Admin & Designated DPO Approval Authority (`users.is_dpo`):** A `SUPER_ADMIN` can assign or revoke Data Protection Officer (`DPO`) approval authority on any `ADMIN` or second `SUPER_ADMIN` via `PATCH /api/grc/super-admin/users/{id}/dpo`. Every verified DSAR export request immediately alerts **all `SUPER_ADMIN`s and all designated `DPO`s** via `/messages` + email. Regular non-DPO `ADMIN`s see a **read-only** DSAR queue (`403 Forbidden` on release attempts).
- **7-Day Release Window & Automated Daily Reminders (`dsar_requests`):** Upon approval by a `SUPER_ADMIN` or `DPO`, the user receives an authenticated download window valid for **7 days**. A background FastAPI lifespan sweeper dispatches **daily collection reminders** (`/messages` + email) until the user downloads their data (which sets `downloaded_at` and automatically stops further reminders) or the 7-day window expires (`410 Gone`).
- **Verified Personal Data & Pseudonymized Account Deletion:** Users can erase personal messages/metadata (`POST /api/grc/privacy/delete-data`) or permanently delete their account (`POST /api/grc/privacy/delete-account`). Account deletion enforces a **Last Super-Admin Guard** (blocking org lockout), revokes all active sessions, deletes passkeys/recovery codes/aliases/messages, and pseudonymizes `users` (`deleted_<hash>@erased.remediatehq.invalid`, `"Deleted User"`) so immutable `audit_logs` and `evidence_versions` retain full regulatory integrity.
