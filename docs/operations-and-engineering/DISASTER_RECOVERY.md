# Disaster Recovery & Resilience Runbook — RemediateHQ

> **Category:** Operations & Engineering · **Repository:** `https://github.com/deaduramilade/Remediate-HQ`

## 1. Recovery Scope & Assets

During capstone/development mode, source code is safely stored on GitHub (`deaduramilade/Remediate-HQ`) while persistent operational state resides in PostgreSQL (`users`, `user_sessions`, `otp_tokens`, `controls`, `evidence_items`, `evidence_versions`, `control_tests`, `findings`, `audit_logs`) and private evidence object storage (`STORAGE_BUCKET_NAME` / `PRIVATE_STORAGE_DIR`). Secrets (`.env`) are never stored in Git and must be backed up in the operator's approved secret manager.

---

## 2. Recovery Sequence

1. **Triage & Containment:** Preserve volatile incident details; if credential compromise is suspected, use `/super-admin` kill-switch (`DELETE /api/grc/super-admin/sessions/{id}`) or rotate `SESSION_SECRET_KEY` / `OTP_PEPPER_SECRET` / OAuth secrets immediately.
2. **Infrastructure & Secret Restore:** Provision clean PostgreSQL 15+ instance and restore environment variables from secret vault (never restore credentials from Git).
3. **Database Restoration:** Restore the latest encrypted PostgreSQL snapshot / PITR checkpoint; reapply `REVOKE UPDATE, DELETE ON audit_logs FROM app_user;` and validate `audit_logs`, `controls`, `evidence_versions`, and `findings` row integrity.
4. **Persistent Volume Reconciliation:** Confirm every `storage_key` referenced in `evidence_versions` and `findings.remediation_storage_key` resolves cleanly in the mounted Railway Persistent Volume (`/app/storage/private`).
5. **Re-Seed Check (Non-Destructive):** For clean baseline environments only, execute `PYTHONPATH=backend python -m app.db.seed --strict` (idempotent guard skips existing records without overwriting live changes).
6. **Validation Before Reopening Traffic:** Verify authentication (`24h` vs. `12h` session rules), SoD `403` guards, protected attachment access (`403` + `ATTACHMENT_ACCESS_DENIED`), and dashboard/export report parity.

---

## 3. Target Exercises

Before enterprise production launch, service owners should formalize `RTO`/`RPO` SLAs aligned with PayBridge NG settlement tiers and execute timed PostgreSQL + private object storage restoration drills at least semi-annually (`CTL-06`, `CTL-07`).
