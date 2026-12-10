# Persistence & Private Object Storage Architecture — RemediateHQ

> **Category:** Architecture & Design · **Repository:** `https://github.com/deaduramilade/Remediate-HQ`

## 1. Current Persistence Architecture

RemediateHQ implements a dual-mode persistence architecture designed for seamless progression from keyless local development to production PostgreSQL + private object storage:

1. **PostgreSQL + SQLAlchemy 2.0 ORM ([models/grc.py](../../backend/app/models/grc.py), [session.py](../../backend/app/db/session.py)):**
   * 9 normalized relational tables defined in [schema.sql](../../backend/app/db/schema.sql) and SQLAlchemy ORM using portable `Uuid(as_uuid=True)` columns.
   * [session.py](../../backend/app/db/session.py) enforces `validate_database_url(...)` so blank, placeholder (`db_user_placeholder`, `placeholder`, `changeme`, `<...>`), or malformed DSNs are rejected loudly whenever live DB / `--strict` mode is invoked.
   * [seed.py](../../backend/app/db/seed.py) seeds the PayBridge NG dataset idempotently: repeated invocations skip already-present IDs and return `0` duplicate inserts.
   * [grc_service.py](../../backend/app/services/grc_service.py) synchronizes reads and commits all state transitions and `AuditLog` entries transactionally to the configured SQLAlchemy database (falling back cleanly to `_grc_store` only in local development when `DATABASE_URL` is unset or a template placeholder).

2. **Private Evidence Object Storage ([storage_service.py](../../backend/app/services/storage_service.py)):**
   * Evidence and CAPA attachments never land inside public Next.js/web directories (`public/`).
   * Uploads undergo strict **filename traversal sanitization** (`../../` stripped, restricted characters), **extension & MIME allowlist verification** (blocking executables, HTML, SVG, scripts), and **`MAX_UPLOAD_SIZE_MB` enforcement** (`413`).
   * Stored under non-guessable UUID keys (`evidence/{evidence_id}/{uuid}-{safe_name}` or `capa/{finding_id}/{uuid}-{safe_name}`) with SHA-256 checksums inside the mounted Railway Persistent Volume (`RAILWAY_VOLUME_MOUNT_PATH` / `PRIVATE_STORAGE_DIR=storage/private`, Git-ignored).
   * Retrieval (`authorize_attachment_download` & `download_protected_attachment_bytes`) is fail-closed: only assigned owners, reviewers, auditors, admins, and super-admins may receive HMAC-signed URLs or binary streams; unauthorized attempts return `403 Forbidden` and durably write `ATTACHMENT_ACCESS_DENIED` to `audit_logs`.

---

## 2. Production Operational Targets

Before moving RemediateHQ from synthetic PayBridge NG data to live institutional operations, operators must provision:
* Managed PostgreSQL 15+ with automated encrypted point-in-time recovery (PITR) backups and executed `REVOKE UPDATE, DELETE ON audit_logs FROM app_user;` immutability grants.
* Mounted Railway Persistent Volume (`/app/storage/private`) outside public web roots, encrypted at rest by Railway, lifecycle retention aligned with NDPA 2023 schedules, and short-lived HMAC-signed URLs (`SIGNED_URL_TTL_SECONDS=300`).
* Redis or replicated PostgreSQL backing for OTP rate-limiting counters across multi-worker API deployments.
* Formal business-impact analysis establishing approved `RTO` / `RPO` objectives and timed restore drills ([DISASTER_RECOVERY.md](../operations-and-engineering/DISASTER_RECOVERY.md)).
