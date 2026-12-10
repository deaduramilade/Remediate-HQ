# RemediateHQ Production & Legal Readiness Checklist

**Platform:** RemediateHQ — Control Evidence & Compliance Assurance Platform  
**Repository:** `https://github.com/deaduramilade/Remediate-HQ`  
**Context:** GRC208 Capstone (Group 2) — Fictitious Nigerian FinTech (`PayBridge NG`)  
**Last Reviewed:** 2026-11-20

> **Non-Certification Notice:** The legal templates in `docs/legal/` support RemediateHQ capstone demonstration and pre-production engineering hygiene. Completing this checklist does not constitute formal legal advice, NDPC registration, or Central Bank of Nigeria (CBN) regulatory accreditation. Any operator moving RemediateHQ beyond synthetic PayBridge NG data into live production must complete and approve every item below with qualified legal and compliance counsel.

---

## 1. Entity Accountability & Nigerian Regulatory Mapping

- [ ] Legal entity name, RC/incorporation number, registered Lagos/Abuja business address, and compliance contact published.
- [ ] Designated Data Controller / Data Processor roles assigned and Data Protection Officer (DPO) contact recorded per the **Nigeria Data Protection Act (NDPA 2023)** and Nigeria Data Protection Commission (NDPC) guidelines.
- [ ] Alignment verified with applicable sector obligations (e.g., **CBN Risk-Based Cybersecurity Framework & Guidelines**, PCI-DSS where payment card scope applies, and contractual SLA terms).
- [ ] Governing law, jurisdiction, and institutional dispute-resolution forum ratified in production Terms & Conditions.

---

## 2. Authentication, Session Governance & Bot Defense Verification

- [ ] Live **Cloudflare Proxy + WAF + Turnstile** keys provisioned via environment variables (no dummy sandbox fallback in non-development environments).
- [ ] Transactional **Resend / SMTP** Email OTP delivery active (`OTP_PEPPER_SECRET` set cleanly outside Git; 6-digit OTPs hashed with SHA-256 and 10-minute TTL + 3-attempt lockout verified).
- [ ] Production **Google Cloud OAuth 2.0** and **Microsoft Entra ID** redirect URIs locked down to HTTPS origins (`PKCE S256` enabled; default self-provisioned role restricted to `CONTROL_OWNER`).
- [ ] Strict **non-sliding session limits** verified in production logs: `24h` max for Standard Users (`CONTROL_OWNER`, `EVIDENCE_REVIEWER`, `READ_ONLY_AUDITOR`) and `12h` strict for `ADMIN` and `SUPER_ADMIN`.
- [ ] Role elevation (`PATCH /api/grc/super-admin/users/{id}/role`) tested to confirm immediate revocation of prior 24h sessions.

---

## 3. Compliance Invariants & Segregation of Duties (SoD) Attestation

- [ ] **Decoupled Effectiveness:** Verified that uploading or accepting evidence (`EV-*`) never alters `controls.effectiveness_status` (`Not Assessed` until independently tested on `/testing`).
- [ ] **Server-Side SoD (`403 Forbidden`):** Verified for evidence review, control effectiveness testing, and CAPA closure/reopening—even when the actor holds `ADMIN` or `SUPER_ADMIN`.
- [ ] **Immutable Version Stack:** Verified that replacement uploads create `v2`, `v3`, ... while permanently preserving `v1` rejection reasons (`EV-019` baseline) and timestamps.
- [ ] **Append-Only Audit Trail:** Executed `REVOKE UPDATE, DELETE ON audit_logs FROM app_user;` in production PostgreSQL and verified `ATTACHMENT_ACCESS_DENIED` events log on `403` download attempts.

---

## 4. Private Storage, Retention, Subprocessors & Continuity

- [ ] Evidence attachments routed to mounted **Railway Persistent Volume** (`RAILWAY_VOLUME_MOUNT_PATH` / `PRIVATE_STORAGE_DIR`, outside web roots) served exclusively via RBAC-checked download endpoints and signed URLs (`SIGNED_URL_TTL_SECONDS`).
- [ ] Allowed extensions, MIME type validation, filename traversal sanitization, and `MAX_UPLOAD_SIZE_MB` limits enforced.
- [ ] All real subprocessors (Cloudflare, Railway hosting/Postgres/volume, Resend/SMTP) disclosed with cross-border transfer safeguards where data leaves Nigeria.
- [ ] PostgreSQL encrypted backup schedule, tested restoration drill (`RTO` / `RPO`), and legal hold / deletion SOPs verified (see [PERSISTENCE.md](../architecture/PERSISTENCE.md) and [DISASTER_RECOVERY.md](../operations-and-engineering/DISASTER_RECOVERY.md)).
- [ ] Verified clean repository state: zero secrets committed, `.skills/` and `.env*` strictly ignored, and non-certification disclaimers active across dashboards and CSV/PDF exports.
