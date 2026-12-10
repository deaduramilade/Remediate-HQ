# Production Readiness & Capstone Roadmap — RemediateHQ

> **Category:** Governance & Project · **Repository:** `https://github.com/deaduramilade/Remediate-HQ`

## Phase 1: Core GRC208 Platform, Session Hardening & Admin Collaboration (Completed)
- **Auth & Edge Security:** `/login`, Cloudflare Turnstile gate, Passwordless Email OTP (`5/15m` rate limit, `3`-strike lockout), Google & Microsoft OAuth 2.0 PKCE `S256`, Web Audio cues (`sound-cues.ts`), sign-in/sign-up transactional email alerts, `20m`/`30m` Cloudflare Turnstile lock (`423` + `POST /api/auth/session/resume`), and `24h` vs. `12h` strict non-sliding sessions.
- **Core GRC Workflows & Settings:** `/dashboard`, `/controls`, `/evidence`, `/testing`, `/findings`, `/reports`, `/audit-log`, `/admin`, `/super-admin`, `/settings` (editable display name, audio/email/banner toggles, personal session tracker), public legal routes (`/privacy`, `/cookies`, `/terms`), strict `0.2cm` full-width `.rhq-container` UX, intelligent domain workload routing, and notification matrix.
- **Admin Telemetry & Scheduling:** Profile-only bounded Admin Work-Time Tracker (`<= 90s`/heartbeat), live Online Presence Badges + native PinUI `PresenceCards`, non-intrusive Corner Admin Login/Logout Banner, private in-app Admin Attendance Log, and interactive Work & Deadline Calendar.
- **Database & Storage Wiring:** Validated PostgreSQL session/ORM models with additive column migrations, idempotent `seed.py` PayBridge NG dataset, transactional GRC DB synchronization, and `storage_service.py` private storage with RBAC-checked artifact streaming and `ATTACHMENT_ACCESS_DENIED` logging.

## Phase 2: Cloud Provisioning & Live Capstone Defense (Active)
- Configure managed PostgreSQL, Railway Persistent Volume (`/app/storage/private`), live Cloudflare Turnstile keys, FIDO2/WebAuthn RP settings, and Resend/SMTP relay in deployment secrets (`.env`).
- Run live `seed.py --strict` twice in deployed PostgreSQL and execute end-to-end smoke walkthrough covering all 10 GRC208 scenarios (`CTL-02`, `EV-014`, `EV-019`, `FND-04`, SoD `403`, Turnstile resume `423`, `/settings`, `PresenceCards`, report parity, kill-switch).
- Package final E-Campus submission before **December 15, 2026 at 11:59 PM WAT**: live app, setup guide, 200–300 word abstract, PDF docs, 8–12 min walkthrough video, 10–12 presentation slides, and Group 2 contribution matrix.

## Phase 3: Post-Capstone Enterprise Hardening (Future Scope)
- Add distributed Redis backing for rate limits across multi-instance backend workers.
- Integrate background antivirus scanning on uploaded evidence binaries before marking files ready for review.
- Add SIEM webhook streaming for `audit_logs` events (`ATTACHMENT_ACCESS_DENIED`, `SESSION_REVOKED_KILLSWITCH`, `SUPER_ADMIN_ROLE_UPDATED`).
