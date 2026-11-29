# Deployment Guide — RemediateHQ

> **Category:** Operations & Engineering · **Repository:** `https://github.com/deaduramilade/Remediate-HQ`

## 1. Current Status

**RemediateHQ** is ready for capstone/staging deployment once environment secrets and managed infrastructure are provisioned in `.env` / cloud platform settings. Source code contains **zero hardcoded credentials**; all runtime secrets inject cleanly via environment variables.

---

## 2. Recommended Edge & Cloud Topology (Cloudflare + Frontend/Backend + Postgres)

1. **Edge Security (Cloudflare Free / Proxy + WAF + Turnstile):**
   * Front custom domain traffic with Cloudflare Proxy (`Full (Strict)` SSL/TLS), OWASP managed rules, and Cloudflare Turnstile on `/login`.
2. **Frontend (`frontend/` — Next.js 15 App Router on Railway / Vercel):**
   * Build with `npm run build` and start with `npm run start` (`NODE_ENV=production`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_API_BASE_URL` / `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_CLOUDFLARE_TURNSTILE_SITE_KEY`).
   * Set `NEXT_PUBLIC_API_BASE_URL` (or `NEXT_PUBLIC_API_URL`) to the HTTPS FastAPI origin (`Secure` session cookies require HTTPS origins; production builds never fall back to `localhost`).
3. **Backend (`backend/` — FastAPI + SQLAlchemy on Railway):**
   * Start with `uvicorn app.main:app --host 0.0.0.0 --port $PORT` (with `PYTHONPATH=backend` or root directory `backend/`), `ENVIRONMENT=production`, `CORS_ALLOWED_ORIGINS` / `CORS_ORIGINS`, `WEBAUTHN_RP_ID`, `WEBAUTHN_RP_NAME`, and `WEBAUTHN_ALLOWED_ORIGINS` (disables dev OTP previews, enforces `Secure` cookie flag, disables Turnstile dev fallback, fails closed on missing secrets/DB) and configure `USER_SESSION_LOCK_MINUTES=20` / `ADMIN_SESSION_LOCK_MINUTES=30`.
4. **Database (`PostgreSQL 15+`):**
   * Initialize schema with [backend/app/db/schema.sql](../../backend/app/db/schema.sql) (includes `user_passkeys` table and idempotent `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` statements for Turnstile `verified_at`, `users` preference flags, and `user_sessions` presence/work-time telemetry), seed PayBridge NG baseline cleanly (`PYTHONPATH=backend python -m app.db.seed --strict`), and run `REVOKE UPDATE, DELETE ON audit_logs FROM app_user;` to enforce DB-level audit immutability.
5. **Private Storage (`Cloudflare R2` / `AWS S3`):**
   * Provision private bucket (`Block All Public Access`), set `STORAGE_BUCKET_NAME`, `STORAGE_ENDPOINT_URL`, `STORAGE_REGION`, `STORAGE_ACCESS_KEY_ID`, `STORAGE_SECRET_ACCESS_KEY`, `SIGNED_URL_TTL_SECONDS=300`, and `MAX_UPLOAD_SIZE_MB=10`.
6. **Transactional Email, Passkeys & Optional Telemetry:**
   * Configure `RESEND_API_KEY` (or SMTP host/port/user/password), `EMAIL_FROM_ADDRESS`, `OTP_PEPPER_SECRET`, `SESSION_SECRET_KEY`, `WEBAUTHN_RP_ID` / `WEBAUTHN_ALLOWED_ORIGINS`, and optional `SENTRY_DSN`.

---

## 3. Pre-Release Deployment Checklist

1. Run `python -m py_compile`, backend verification suites, `npx tsc --noEmit`, and `npm run build`.
2. Confirm `git status` shows zero `.env*` (except `.env.example`), `.skills/`, or `storage/private/` artifacts.
3. Run `python -m app.db.seed --strict` once on target Postgres and verify idempotent re-run reports `inserted: 0` across all tables.
4. Confirm non-certification disclaimers appear on `/dashboard` and exported PDF/CSV reports.
