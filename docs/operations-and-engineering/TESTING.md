# Testing & Verification Strategy — RemediateHQ

> **Category:** Operations & Engineering · **Repository:** `https://github.com/deaduramilade/Remediate-HQ`

## 1. Automated Verification Layers

RemediateHQ validates compliance invariants, authentication hardening, database idempotency, private storage guards, and frontend build integrity across deterministic checks:

1. **Python Syntax & Import Integrity:** `python -m py_compile` across every module under `backend/app/`.
2. **Authentication & Session Security:** Turnstile gate (`400` on blank token), OTP rate limits (`5/15m` -> `429`), hashed 6-digit single-use OTPs (`401` on replay), `3`-strike lockout (`403`), Google/Microsoft PKCE `S256` & state CSRF protection (`403`), `24h` vs. `12h` non-sliding TTLs, `HttpOnly; SameSite=Lax; Secure` cookies, elevation session revocation, and `401`/`403` route guards.
3. **Closed-Loop GRC & PayBridge NG Seed Invariants:** `>= 15` controls, `>= 25` evidence items, `>= 8` findings, `CTL-02` (`Accepted` evidence + `Not Assessed` control), `EV-014` (`Expired`), `EV-019` (`v1` Rejected w/ comment retained + `v2`), `FND-04` (`Overdue` + `Reopened`), `https://` link validation, auto-assignment workload balance, SoD `403` enforcement, and Trigger 1–5 notifications.
4. **Reporting Parity, Audit Trail & Consoles:** Live SQL/dashboard filter parity across CSV & `%PDF-1.4` exports, CWE-1236 formula neutralization, non-certification disclaimer embedding, `/audit-log` event recording, `/admin` control edit & standard role bounds, and `/super-admin` kill-switch & session invalidation.
5. **PostgreSQL Seeding Idempotency & Private Storage:** Strict `DATABASE_URL` placeholder/scheme rejection, repeated `seed_postgres(strict=True)` idempotency (`0` duplicate inserts on 2nd run), durable SQLite/PostgreSQL mutation round-trips after clearing in-memory cache, path-traversal filename sanitization, `.exe`/`.html` MIME rejection (`400`), upload byte limit (`413`), SHA-256 verification, and `403` `ATTACHMENT_ACCESS_DENIED` DB audit persistence.
6. **Frontend Typecheck & Production Build:** `npx tsc --noEmit` and `npm run build` (`next build`) cleanly compiling and typechecking all portal and public routes.

---

## 2. Standard Verification Commands

```bash
# Backend compile & seed validation
PYTHONPATH=backend python -m app.db.seed --validate-only

# Frontend typecheck & production build
cd frontend
npx tsc --noEmit
npm run build
```

All tests must execute against ephemeral keys and fictitious **PayBridge NG** synthetic data—never live customer records or external production APIs.
