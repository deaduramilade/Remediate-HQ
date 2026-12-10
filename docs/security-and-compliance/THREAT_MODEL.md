# Threat Model — RemediateHQ (PayBridge NG FinTech Assurance)

> **Category:** Security & Compliance · **Repository:** `https://github.com/deaduramilade/Remediate-HQ`

## 1. Trust Boundaries & Protected Assets

* **Trust Boundaries:**
  1. Browser client (`frontend/`) <-> Cloudflare Edge / Turnstile & first-party WebAuthn RP (`WEBAUTHN_RP_ID`, `WEBAUTHN_ALLOWED_ORIGINS`);
  2. Authenticated FastAPI API (`/api/auth/*`, `/api/grc/*`) <-> PostgreSQL (`user_sessions`, `user_passkeys`, `otp_tokens`, `controls`, `evidence_items`, `findings`, `audit_logs`);
  3. Backend GRC service <-> Private evidence volume storage (`RAILWAY_VOLUME_MOUNT_PATH` / `PRIVATE_STORAGE_DIR`);
  4. Backend notification dispatcher <-> Resend / SMTP relays.
* **Critical Assets:** Non-sliding session tokens, OTP pepper & Turnstile verification integrity, Segregation of Duties boundaries, immutable `evidence_versions` & `audit_logs`, private uploaded evidence files, and accurate compliance report exports.

---

## 2. Threat Matrix & Implemented Mitigations

| Threat Scenario | Risk | Implemented Control in RemediateHQ | Verification Status |
| :--- | :--- | :--- | :--- |
| **Control Owner Self-Approval / Self-Testing (SoD Bypass)** | Critical | `enforce_segregation_of_duties` enforces `owner_id != current_user.id` across evidence review, `/testing`, and CAPA closure (`403`), including for `ADMIN` & `SUPER_ADMIN`. | Verified (`verify_step3_grc.py`) |
| **Unauthorized Evidence File Download (IDOR)** | Critical | Non-guessable UUID `storage_key`; `/download` & `/artifact` validate RBAC tier or assigned `owner_id`; denied attempts return `403` and write `ATTACHMENT_ACCESS_DENIED` to `audit_logs`. | Verified (`verify_step4.py`, `verify_item2.py`) |
| **Path Traversal or Malicious File Upload** | High | `sanitize_attachment_filename` strips `../` and control chars; `validate_attachment_input` blocks `.exe`, `.sh`, `.html`, `.svg`, `.js`, `.py` (`400`) and caps size at `MAX_UPLOAD_SIZE_MB` (`413`). | Verified (`verify_item2.py`) |
| **OTP Brute-Force / Token Replay / Automated Bots** | High | Cloudflare Turnstile pre-gate; `5/15m` request rate limit (`429`); HMAC-SHA256 hashed OTPs; `3`-strike lockout (`403`); single-use `used_at` invalidation (`401`). | Verified (`verify_auth.py`) |
| **Privilege Escalation Retaining Long-Lived 24h Session** | High | `update_user_role_super_admin` invokes `revoke_all_user_sessions` immediately; newly authenticated admins receive strict non-sliding `12h` TTL. | Verified (`verify_step4.py`) |
| **Spreadsheet Formula Injection in CSV Exports (CWE-1236)** | Medium | `_sanitize_csv_cell` prefixes values beginning with `=`, `+`, `-`, `@`, `\t`, or `\r` with `'`. | Verified (`verify_step4.py`) |
| **Stored/Reflected XSS via Evidence External Links** | Medium | `validate_https_evidence_url` strictly permits `https://` URLs and blocks `javascript:`, `data:`, `vbscript:` (`400`). | Verified (`verify_step3_grc.py`) |
| **Silent Evidence Mutation Overwriting Rejection History** | High | Replacement submissions insert `v(n+1)` row in `evidence_versions` leaving `v1` and `reviewer_comment` intact (`EV-019`). | Verified (`verify_step3_grc.py`) |
| **Auto-Certifying Untested Controls (`Accepted` = `Effective`)** | High | `review_evidence_item` updates `evidence_status` only; `effectiveness_status` updates exclusively in `execute_control_test` (`CTL-02` invariant). | Verified (`verify_step3_grc.py`) |
| **Secret Leakage via `.env` or `.skills/` Commits** | Critical | Hardened [`.gitignore`](../../.gitignore) + environment-only Pydantic config + automated secret scan prior to pushes. | Verified |
| **Long-Idle Session Hijacking (`20m` / `30m` Check)** | High | `verified_at` Turnstile checkpoint locks sessions after `20m` (User) / `30m` (Admin), returning `423` until resumed (`POST /api/auth/session/resume`) without extending `24h` / `12h` cap. | Verified (`verify_session_turnstile_lock.py`) |
| **Self-Service Role Escalation / Display-Name XSS** | High | `AccountSettingsUpdatePayload` sets `extra="forbid"` (blocking `role`/`email` mutation) and rejects `<`, `>`, `{`, `}` in `full_name`. | Verified (`verify_account_presence_worktime.py`) |
| **Cross-User Session Termination** | High | `DELETE /api/auth/sessions/{session_id}` asserts `target.user_id == caller.user.id`, returning `403 Forbidden` on peer sessions. | Verified (`verify_account_presence_worktime.py`) |
| **Private Admin Work-Time Exposure** | Medium | `GET /api/auth/account/work-time` and `GET /api/grc/admin/attendance` scope queries strictly to `session.user.id` (`403` for non-admins); `GET /api/grc/admin/presence` and `GET /api/grc/admin/calendar` omit `worked_seconds` and numeric hours. | Verified (`verify_account_presence_worktime.py`) |
| **Third-Party IdP Supply-Chain Blast Radius & Phishing** | High | Removed Google/Microsoft OAuth in favor of first-party FIDO2/WebAuthn Passkeys (`ES256`/`RS256`, origin & RP ID hash bound, single-use challenges, `sign_count` clone detection `403`, owner-only revocation `403`). | Verified (`verify_account_presence_worktime.py`) |
| **Unbound New Accounts & Shared-Device Passkey Leakage** | High | New OTP signups enforce `requires_passkey_enrollment = True` until a device passkey is bound (`PASSKEY_ENROLLED` + email alert); returning OTP logins on borrowed devices trigger `OTP_DEVICE_RECOVERY_LOGIN` audit + security email and offer temporary single-session access without binding a passkey. | Verified (`verify_account_presence_worktime.py`) |

---

## 3. Residual Engineering Assumptions

- Single-host in-process OTP rate limiting is intended for capstone evaluation and single-replica Railway deployments; multi-worker enterprise deployments must add shared Redis rate-limit state alongside managed PostgreSQL and Railway Persistent Volume backups.
