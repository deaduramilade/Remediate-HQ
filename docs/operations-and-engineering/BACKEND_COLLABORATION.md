# Backend Collaboration Guide — PostgreSQL, Seeding, Storage & Provider Gates

> **Category:** Operations & Engineering · **Branch:** `feat/backend-sla-cloud-wiring`
> **Audience:** Backend collaborator wiring live cloud services before the Nov 25–26, 2026 deployment.

Status legend: **Verified locally** = exercised against SQLite / in-memory fixtures. **Not run live** = needs real credentials in an untracked `.env`; nothing here has been executed against live PostgreSQL, S3/R2, Turnstile, OAuth or email.

## 1. PostgreSQL connection handling (`backend/app/db/session.py`)

| Behaviour | Detail | Status |
| :--- | :--- | :--- |
| Placeholder rejection | `is_placeholder_database_url` rejects blank values and any DSN containing `placeholder`, `changeme`, `replace_with`, `<`, `>` | Verified locally |
| Scheme/host/db checks | `validate_database_url` accepts only `postgresql://`, `postgresql+psycopg://`, `postgresql+psycopg2://` with a hostname and database name | Verified locally |
| SQLite | Allowed **only** when `ENVIRONMENT` is `test`/`testing` | Verified locally |
| Engine | Lazy, cached, `pool_pre_ping=True`; call `reset_engine()` after changing env in tests | Verified locally |
| Live PostgreSQL | Not run live |

Valid DSN shape: `postgresql+psycopg://<user>:<password>@<host>:5432/<database>` — set in untracked `.env` only.

## 2. Idempotent seeding (`backend/app/db/seed.py`)

```bash
PYTHONPATH=backend python -m app.db.seed --validate-only   # no DB needed
PYTHONPATH=backend python -m app.db.seed --strict          # needs live DATABASE_URL
```

- `--validate-only` checks >=15 controls, >=25 evidence, >=8 findings and the `EV-014`, `EV-019`, `CTL-02`, `FND-04` edge cases.
- `--strict` fails (non-zero exit) on a missing/placeholder/malformed `DATABASE_URL`. Run it **twice** on a live DB; the second run must insert `0` rows (`inserted` all zeros).
- **Role sync:** if an existing user's role differs from the seed (e.g. `ADMIN` -> `SUPER_ADMIN`), the seed updates the role and **revokes that user's live sessions**, reported as `user_roles_synced`. This prevents a 24h-era session surviving under a 12h strict role.

## 3. Session TTL & the "23h vs 11h" countdown fix (`session_service.py`)

- **Bug:** `validate_session_token` derived `ttl_policy_hours` from the user's *current* role but returned the `expires_at` stamped at sign-in. After a role elevation without revocation, the UI showed e.g. `23h left` beside a `12h` policy.
- **Fix:** `_effective_session_expiry` clamps expiry to `min(stored_expiry, created_at + current_role_TTL)`. Countdown can never exceed the role's policy; a privileged session older than 12h returns `401`.
- **Regression test:** `PYTHONPATH=backend python backend/tests/verify_session_ttl_clamp.py` (4 checks).
- The 24h / 12h non-sliding policy is unchanged.

## 4. Private storage (`storage_service.py`)

Path-traversal-safe filenames, extension and MIME allow-list, byte limit (`413`), SHA-256 digest, HMAC-signed URLs (`SIGNED_URL_TTL_SECONDS` 60–900), RBAC `403` + `ATTACHMENT_ACCESS_DENIED` audit. Local files live under `PRIVATE_STORAGE_DIR` (Git-ignored). Live S3/R2 read/write: **not run live**.

## 5. Fail-closed provider checks outside `development`

`ENVIRONMENT` other than `development` refuses to start auth flows when these are missing or placeholders: `SESSION_SECRET_KEY`, `CLOUDFLARE_TURNSTILE_SECRET_KEY`, OAuth client IDs/secrets/redirects, an email provider (`RESEND_API_KEY` or SMTP), and a valid `DATABASE_URL`. Only the non-secret variable **names** belong in `.env.example`.

## 6. Collaborator checklist

1. Create untracked `.env` from `.env.example` and fill real values.
2. `seed --strict` twice; confirm second run is all zeros.
3. Run `REVOKE UPDATE, DELETE ON audit_logs FROM app_user;`.
4. Run the verification suites and `verify_session_ttl_clamp.py`.
5. Never commit `.env*` (except `.env.example`), `.skills/`, `storage/private/`, or local DB files.
