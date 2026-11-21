# Database Schema, Seed Requirements & API Contract — RemediateHQ

> **Category:** Architecture & Design · **Repository:** `https://github.com/deaduramilade/Remediate-HQ`  
> **Artifacts:** [schema.sql](../../backend/app/db/schema.sql) · [models/grc.py](../../backend/app/models/grc.py) · [schemas/grc.py](../../backend/app/schemas/grc.py) · [seed.py](../../backend/app/db/seed.py)

## 1. Core Relational Schema (9 Tables)

1. **`users`** — Accounts (`CONTROL_OWNER`, `EVIDENCE_REVIEWER`, `READ_ONLY_AUDITOR`, `ADMIN`, `SUPER_ADMIN`), `domain_specialty`, `is_active`.
2. **`user_sessions`** — Non-sliding `expires_at` (`+24h` standard vs. `+12h` privileged), `token_hash` (`SHA-256`), `auth_provider`, `revoked_at`.
3. **`otp_tokens`** — 6-digit OTPs stored as `HMAC-SHA256(pepper, email:otp)` with `10m` TTL, `attempts` (3-strike lockout), and `used_at` single-use guard.
4. **`controls`** — Controls (`CTL-01`..`CTL-15+`) with NIST CSF 2.0 codes, regulatory references, and decoupled `evidence_status` & `effectiveness_status`.
5. **`evidence_items`** — Requests & submissions across `Requested`, `Submitted`, `Under Review`, `Accepted`, `Rejected`, `Expired` plus `due_date`, `expiry_date`, `current_version`.
6. **`evidence_versions`** — Append-only submission versions (`v1`, `v2`, ...) storing `entry_notes`, `external_link`, `storage_key`, `original_filename`, `review_decision`, `reviewer_id`, and `reviewer_comment`.
7. **`control_tests`** — Independent operating effectiveness test records (`test_procedure`, `sample_examined`, `expected_result`, `actual_result`, `conclusion`).
8. **`findings`** — Audit findings & CAPA tracking (`Open`, `Remediation Submitted`, `Closed`, `Reopened`), remediation proof, `verified_by`, `reopen_reason`, `closed_at`.
9. **`audit_logs`** — Immutable event trail (`REVOKE UPDATE, DELETE ON audit_logs FROM app_user;`) recording governance, workflow transitions, report exports, and `ATTACHMENT_ACCESS_DENIED`.

---

## 2. Database Engine, Validation & Idempotent Seeding

* [session.py](../../backend/app/db/session.py): `validate_database_url` strictly rejects blank values, `.env.example` placeholder markers (`placeholder`, `changeme`, `replace_with`, `<`, `>`), and invalid URL schemes (allowing `sqlite://` only in test contexts and requiring `postgresql://`, `postgresql+psycopg://`, or `postgresql+psycopg2://` otherwise).
* [seed.py](../../backend/app/db/seed.py): Validates dataset invariants (`--validate-only`), skips gracefully in non-strict dev mode when `DATABASE_URL` uses placeholders, fails loudly under `--strict`, and idempotently inserts missing records so repeated runs insert `0` duplicates.
* [grc_service.py](../../backend/app/services/grc_service.py): Automatically connects to PostgreSQL when `has_configured_database_url()` is true, auto-seeds an empty database once, hydrates reads directly from SQL, and persists all mutations and `AuditLog` entries transactionally (falling back cleanly to `_grc_store` in local keyless development).

---

## 3. Mandatory GRC208 PayBridge NG Seed Baseline

| Requirement | Seed Record / Volume | Expected Invariant |
| :--- | :--- | :--- |
| Security Controls | `15` controls (`CTL-01`..`CTL-15`) | Mapped to NIST CSF 2.0 across 5 Nigerian FinTech domains |
| Evidence Entries | `25` items (`EV-001`..`EV-025`) | Covers `Requested`, `Submitted`, `Under Review`, `Accepted`, `Rejected`, `Expired` |
| Audit Findings | `8` findings (`FND-01`..`FND-08`) | Covers `Open`, `Remediation Submitted`, `Closed`, `Reopened` |
| Expired Evidence | `EV-014` | Status `Expired` with past `expiry_date` flagged on dashboard KPIs |
| Rejected + Replaced History | `EV-019` | `v1` retained with `Rejected` + mandatory comment beneath `v2` replacement |
| Accepted Evidence vs. Untested Control | `CTL-02` | `evidence_status = Accepted` while `effectiveness_status = Not Assessed` |
| Overdue & Reopened CAPA | `FND-04` | Past `due_date`, `status = Reopened`, non-empty `reopen_reason` |
