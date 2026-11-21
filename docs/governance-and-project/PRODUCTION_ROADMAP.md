# Production Readiness & Capstone Roadmap — RemediateHQ

> **Category:** Governance & Project · **Repository:** `https://github.com/deaduramilade/Remediate-HQ`

## Phase 1: Core GRC208 Platform & Persistence (Completed)
- **Auth & Edge Security:** `/login`, Cloudflare Turnstile gate, Passwordless Email OTP (`5/15m` rate limit, `3`-strike lockout), Google & Microsoft OAuth 2.0 PKCE `S256`, `24h` vs. `12h` strict non-sliding sessions.
- **Core GRC Workflows:** `/dashboard`, `/controls`, `/evidence`, `/testing`, `/findings`, `/reports`, `/audit-log`, `/admin`, `/super-admin`, intelligent domain workload routing, and notification matrix.
- **Database & Storage Wiring:** Validated PostgreSQL session/ORM models, idempotent `seed.py` PayBridge NG dataset, transactional GRC DB synchronization, and `storage_service.py` private storage with RBAC-checked artifact streaming and `ATTACHMENT_ACCESS_DENIED` logging.

## Phase 2: Cloud Provisioning & Live Capstone Defense (Active)
- Configure managed PostgreSQL, Cloudflare R2 private bucket, live Cloudflare Turnstile keys, Google/Microsoft OAuth apps, and Resend/SMTP relay in deployment secrets (`.env`).
- Run live `seed.py --strict` twice in deployed PostgreSQL and execute end-to-end smoke walkthrough covering all 10 GRC208 scenarios (`CTL-02`, `EV-014`, `EV-019`, `FND-04`, SoD `403`, report parity, kill-switch).
- Package final E-Campus submission before **December 15, 2026 at 11:59 PM WAT**: live app, setup guide, 200–300 word abstract, PDF docs, 8–12 min walkthrough video, 10–12 presentation slides, and Group 2 contribution matrix.

## Phase 3: Post-Capstone Enterprise Hardening (Future Scope)
- Add distributed Redis backing for rate limits across multi-instance backend workers.
- Integrate background antivirus scanning on uploaded evidence binaries before marking files ready for review.
- Add SIEM webhook streaming for `audit_logs` events (`ATTACHMENT_ACCESS_DENIED`, `SESSION_REVOKED_KILLSWITCH`, `SUPER_ADMIN_ROLE_UPDATED`).
