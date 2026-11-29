# Testing & Verification Strategy — RemediateHQ

> **Category:** Operations & Engineering · **Repository:** `https://github.com/deaduramilade/Remediate-HQ`

## 1. Automated Verification Layers

RemediateHQ validates compliance invariants, authentication hardening, database idempotency, private storage guards, and frontend build integrity across deterministic checks:

1. **Python Syntax & Import Integrity:** `python -m py_compile` across every module under `backend/app/`.
2. **Authentication, Turnstile Lock & Session Security:** Turnstile gate (`400` on blank token), OTP rate limits (`5/15m` -> `429`), hashed 6-digit single-use OTPs (`401` on replay), `3`-strike lockout (`403`), FIDO2/WebAuthn Passkey registration & ES256/RS256 signature verification, challenge replay (`401`), origin/RP-ID & `sign_count` clone checks (`403`), `20m`/`30m` Turnstile session lock (`423` + `/api/auth/session/resume`), `24h` vs. `12h` non-sliding TTLs + role-elevation TTL clamping (`verify_session_ttl_clamp.py`, `verify_session_turnstile_lock.py`), `HttpOnly; SameSite=Lax; Secure` cookies, elevation session revocation, and `401`/`403` route guards.
3. **Settings, Auth Emails, Passkeys, Presence, Activity-Responsive Work-Time, CAPA SLA, Attendance & Calendar (`verify_account_presence_worktime.py`, `9/9`):** Sign-up vs. sign-in email triggers & `email_login_alerts` opt-out, sanitized `PATCH /api/auth/me` with forbidden role mutation, owner-scoped session termination (`403` on peer sessions), activity-responsive admin work-time (`active_input` `0s` reset, `static_tick` `<= 90s`, `away_flush`/`tab_close` `<= 300s` server-clamped, isolated to caller's own `/settings` profile with `403` for non-admins and zero hour leakage on presence/calendar), WAT (`+01:00`) Findings/CAPA SLA remaining-hours accuracy (`"11h"` vs `"23h"`, WAT midnight boundary, Closed suppression), FIDO2/WebAuthn passkey registration/login/replay/clone/cross-user deletion checks, personal attendance ledger, and monthly Work/Deadline calendar.
4. **Closed-Loop GRC & PayBridge NG Seed Invariants:** `>= 15` controls, `>= 25` evidence items, `>= 8` findings, `CTL-02` (`Accepted` evidence + `Not Assessed` control), `EV-014` (`Expired`), `EV-019` (`v1` Rejected w/ comment retained + `v2`), `FND-04` (`Overdue` + `Reopened`), `https://` link validation, auto-assignment workload balance, SoD `403` enforcement, and automated notifications.
5. **Reporting Parity, Audit Trail & Consoles:** Live SQL/dashboard filter parity across CSV & `%PDF-1.4` exports, CWE-1236 formula neutralization, non-certification disclaimer embedding, `/audit-log` event recording, `/admin` control edit & standard role bounds, and `/super-admin` kill-switch & session invalidation.
6. **PostgreSQL Seeding Idempotency & Private Storage:** Strict `DATABASE_URL` placeholder/scheme rejection, repeated `seed_postgres(strict=True)` idempotency (`0` duplicate inserts on 2nd run), path-traversal filename sanitization, `.exe`/`.html` MIME rejection (`400`), upload byte limit (`413`), SHA-256 verification, and `403` `ATTACHMENT_ACCESS_DENIED` DB audit persistence.
7. **Frontend Typecheck & Production Build:** `npx tsc --noEmit` and `npm run build` (`next build`, `18/18` routes) cleanly compiling and typechecking all portal, `/settings`, and public legal routes.

---

## 2. Standard Verification Commands

```bash
# Backend compile, regression suites & seed validation
PYTHONPATH=backend python -m app.db.seed --validate-only
PYTHONPATH=backend python backend/tests/verify_session_ttl_clamp.py
PYTHONPATH=backend python backend/tests/verify_session_turnstile_lock.py
PYTHONPATH=backend python backend/tests/verify_account_presence_worktime.py

# Frontend typecheck & production build
cd frontend
npx tsc --noEmit
npm run build
```

All tests must execute against ephemeral keys and fictitious **PayBridge NG** synthetic data—never live customer records or external production APIs.
