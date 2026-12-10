# Residual-Risk Register — RemediateHQ

> **Category:** Security & Compliance · **Repository:** `https://github.com/deaduramilade/Remediate-HQ`  
> **Scope:** GRC208 Capstone (Group 2) Technical & Operational Risk Tracking

This register tracks architectural and operational risks across **RemediateHQ**. Technical controls implemented for the GRC208 Capstone are noted alongside open enterprise production gates requiring institutional sign-off before handling live FinTech data.

| Risk ID | Risk Description & Scope | Severity | Mitigation Implemented in Repository | Remaining Production Gate | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **RHQ-R01** | **Fictitious Dataset / Pre-Production Evaluation Mistaken for Certification** | High | Explicit non-certification banners pinned on `/dashboard`, `/reports`, CSV/PDF exports, and legal notices. | Obtain qualified legal/compliance sign-off before live regulatory submissions. | Mitigated (UI/Export) |
| **RHQ-R02** | **Control Owner Self-Approval or Self-Verification of Controls/CAPAs** | Critical | Backend `enforce_segregation_of_duties` (`403 Forbidden`) enforced across evidence review, testing, and CAPA closure, even for Admins. | Periodic RBAC/SoD audit log review in `/audit-log`. | Mitigated (Code Verified) |
| **RHQ-R03** | **Auto-Marking Controls Effective on Evidence Upload** | Critical | Decoupled `evidence_status` and `effectiveness_status` (`CTL-02` invariant); only `/testing` updates effectiveness. | Include untested-control KPI review in governance syncs. | Mitigated (Code Verified) |
| **RHQ-R04** | **Unauthorized Evidence Attachment Download / Traversal / Malware** | High | `storage_service.py` path sanitization, MIME/extension allowlist, size bounds (`413`), private Railway Persistent Volume storage, and `403` + `ATTACHMENT_ACCESS_DENIED` audit log. | Add async malware AV scanning pipeline on uploaded volume artifacts before broad enterprise rollout. | Partially Mitigated |
| **RHQ-R05** | **Single-Host OTP Rate Limiting & Development Storage Fallback** | Medium | `5/15m` OTP rate limiting & strict `ENVIRONMENT != development` fail-closed guards; PostgreSQL ORM & `seed.py` wired cleanly. | Configure managed PostgreSQL, Redis rate-limit store, and real `SMTP`/`RESEND_API_KEY` in production `.env`. | Open (Deployment) |
| **RHQ-R06** | **Compromised Privileged Session Persistence (`ADMIN` / `SUPER_ADMIN`)** | High | Strict non-sliding `12h` Admin TTL (`24h` User), role-promotion session revocation, and `/super-admin` kill-switch. | Monitor session kill-switch alerts & review privileged sessions quarterly. | Mitigated (Code Verified) |
| **RHQ-R07** | **Live Disaster Recovery (`RTO`/`RPO`) & Restore Drills** | High | Transactional PostgreSQL schema + idempotent `seed.py` + backup guidance in [DISASTER_RECOVERY.md](../operations-and-engineering/DISASTER_RECOVERY.md). | Provision cloud PITR backups and execute timed restore drill before go-live. | Open (Operations) |
| **RHQ-R08** | **Credential / `.env` / `.skills/` Exposure in Git History** | Critical | Hardened [`.gitignore`](../../.gitignore), `BaseSettings` env-only config, `.env.example` dummy templates, and pre-push scans. | Enforce branch protection & secret scanning hooks in GitHub repository settings. | Mitigated (Hygiene Verified) |
