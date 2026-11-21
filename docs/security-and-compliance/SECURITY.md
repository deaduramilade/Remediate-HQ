# Security Policy — RemediateHQ

> **Category:** Security & Compliance · **Repository:** `https://github.com/deaduramilade/Remediate-HQ`

## 1. Supported Scope & Vulnerability Reporting

This policy covers the **RemediateHQ** repository (`deaduramilade/Remediate-HQ`), covering the Next.js portal (`frontend/`), FastAPI service (`backend/`), PostgreSQL schema, and private object storage integrations developed by **GRC208 Capstone Group 2**.

* **Private Disclosure:** Never open public GitHub issues for authentication bypasses, SoD privilege escalations, attachment leakage, exposed secrets, or XSS vulnerabilities. Report issues privately to project maintainers and the Course Sponsor ([charter.md](../governance-and-project/charter.md)).
* Include affected file paths/endpoints, reproduction steps using synthetic **PayBridge NG** accounts, expected vs. actual HTTP status codes, and suggested remediation.

---

## 2. Credential & Secret Management Rules

- **Zero Hardcoded Secrets:** Database DSNs (`DATABASE_URL`), Cloudflare Turnstile keys, `SESSION_SECRET_KEY`, `OTP_PEPPER_SECRET`, Resend/SMTP secrets, OAuth client secrets, and S3/R2 storage keys MUST be injected exclusively via environment variables (see [`.env.example`](../../.env.example)).
- **Untracked Secret & Artifact Boundaries:** [`.gitignore`](../../.gitignore) strictly blocks `.env*` (except `!.env.example`), `.skills/`, private keys (`*.pem`, `*.key`), local SQLite DBs, and private uploads (`storage/private/`).
- **Client Bundle Boundary:** Only `NEXT_PUBLIC_*` non-secret identifiers (`NEXT_PUBLIC_CLOUDFLARE_TURNSTILE_SITE_KEY`, `NEXT_PUBLIC_API_BASE_URL`) may enter `frontend/src/`.

---

## 3. Fail-Closed Production Gates

RemediateHQ must not be exposed on public production infrastructure unless:
1. `ENVIRONMENT` is set to a non-development mode (`production` / `staging`), disabling dev OTP previews and dev Turnstile fallbacks;
2. `DATABASE_URL` points to managed PostgreSQL with `REVOKE UPDATE, DELETE ON audit_logs FROM app_user;` enforced;
3. Real `OTP_PEPPER_SECRET`, `CLOUDFLARE_TURNSTILE_SECRET_KEY`, email provider credentials, and HTTPS `CORS_ALLOWED_ORIGINS` are configured; and
4. Private S3/Cloudflare R2 storage (`STORAGE_*`) blocks unauthenticated public bucket reads.
