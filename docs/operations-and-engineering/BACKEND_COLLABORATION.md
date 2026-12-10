# Backend Collaboration Guide — PostgreSQL, Seeding, Storage & Provider Gates

> **Category:** Operations & Engineering · **Active Branch:** `feat/session-turnstile-lock`  
> **Audience:** Collaborators wiring live cloud services before deployment (`960520d` synced locally).

Status legend: **Verified locally** = exercised against SQLite / in-memory fixtures. **Not run live** = needs real credentials in an untracked `.env`; local test suites run offline without live PostgreSQL, Railway Volume mounts, Turnstile, or email relays.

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

## 3. Session TTL, Turnstile Lock & Additive Telemetry Schema (`session_service.py`)

- **TTL Clamping:** `_effective_session_expiry` clamps expiry to `min(stored_expiry, created_at + current_role_TTL)` so promoted sessions cannot outlive `12h` (`verify_session_ttl_clamp.py`, `4` checks).
- **Turnstile Check Lock (`20m` / `30m`):** Sessions lock `20m` (Users) / `30m` (Admins) after `verified_at`, returning `423` until resumed (`POST /api/auth/session/resume`) without extending `24h` / `12h` caps (`verify_session_turnstile_lock.py`, `7` checks).
- **Additive Schema & Isolation:** `_ensure_session_lock_column(engine)` idempotently adds `verified_at`, `last_seen_at`, `current_route`, `current_activity`, `worked_seconds`, `client_ip`, `user_agent` on `user_sessions` and `sound_enabled`, `email_login_alerts`, `email_task_alerts`, `admin_presence_banners` on `users`. Admin work hours remain caller-only (`verify_account_presence_worktime.py`, `8` checks including activity-responsive timer & WAT CAPA SLA).

## 4. Private storage (`storage_service.py`)

Path-traversal-safe filenames, extension and MIME allow-list, byte limit (`413`), SHA-256 digest, HMAC-signed URLs (`SIGNED_URL_TTL_SECONDS` 60–900), RBAC `403` + `ATTACHMENT_ACCESS_DENIED` audit. Private files persist to `RAILWAY_VOLUME_MOUNT_PATH` (`/app/storage/private`) in production or `PRIVATE_STORAGE_DIR` (Git-ignored) locally.

## 5. Fail-closed provider checks outside `development`

`ENVIRONMENT` other than `development` refuses to start auth flows when these are missing or placeholders: `SESSION_SECRET_KEY`, `CLOUDFLARE_TURNSTILE_SECRET_KEY`, OAuth client IDs/secrets/redirects, an email provider (`RESEND_API_KEY` or SMTP), and a valid `DATABASE_URL`. Only the non-secret variable **names** belong in `.env.example`.

## 6. Collaborator checklist

1. Create untracked `.env` from `.env.example` and fill real values.
2. `seed --strict` twice; confirm second run is all zeros.
3. Run `REVOKE UPDATE, DELETE ON audit_logs FROM app_user;`.
4. Run `verify_session_ttl_clamp.py`, `verify_session_turnstile_lock.py`, and `verify_account_presence_worktime.py`.
5. Never commit `.env*` (except `.env.example`), `.skills/`, `storage/private/`, or local DB files.
