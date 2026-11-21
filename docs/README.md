# RemediateHQ Documentation Hub (`docs/`)

**Platform:** **RemediateHQ** — Control Evidence and Compliance Assurance Platform  
**Cohort:** **GRC208 Capstone Project (Group 2)** · Fictitious Nigerian FinTech (**PayBridge NG**)  
**Repository:** `https://github.com/deaduramilade/Remediate-HQ`

---

## Documentation Categories

### 1. [Architecture & Design (`docs/architecture/`)](./architecture/)
- [ARCHITECTURE.md](./architecture/ARCHITECTURE.md) — Platform overview, compliance invariants, auto-assignment algorithm, and notification matrix.
- [DESIGN_AND_STRUCTURE.md](./architecture/DESIGN_AND_STRUCTURE.md) — Dark Command-Center & Light Enterprise design tokens, page map, and RBAC matrix.
- [DATABASE_AND_API.md](./architecture/DATABASE_AND_API.md) — 9-table PostgreSQL relational schema, validation/seeding, and mandatory PayBridge NG edge cases.
- [API.md](./architecture/API.md) — FastAPI REST endpoint contracts (`/api/auth/*` and `/api/grc/*`).
- [PERSISTENCE.md](./architecture/PERSISTENCE.md) — PostgreSQL persistence, idempotent seeding, and private object storage isolation (`storage_service.py`).
- [DECISIONS.md](./architecture/DECISIONS.md) — Architecture Decision Records (`ADR-001` through `ADR-007`).

### 2. [Security & Compliance (`docs/security-and-compliance/`)](./security-and-compliance/)
- [SECURITY_AND_AUTH.md](./security-and-compliance/SECURITY_AND_AUTH.md) — Cloudflare Turnstile, Passwordless Email OTP, Google/Microsoft OAuth PKCE, `24h`/`12h` strict sessions, SoD, and attachment hardening.
- [SECURITY.md](./security-and-compliance/SECURITY.md) — Coordinated disclosure, zero-hardcoded-secrets rules, and fail-closed production gates.
- [THREAT_MODEL.md](./security-and-compliance/THREAT_MODEL.md) — Trust boundaries, attack scenarios, implemented controls, and verification mapping.
- [COMPLIANCE.md](./security-and-compliance/COMPLIANCE.md) — Non-certification assurance position and CBN Cybersecurity / NDPA 2023 alignment.
- [POLICY_PACKS.md](./security-and-compliance/POLICY_PACKS.md) — PayBridge NG NIST CSF 2.0 control-to-regulation mapping matrix (`CTL-01`–`CTL-15`).
- [DATA_GOVERNANCE.md](./security-and-compliance/DATA_GOVERNANCE.md) — Classification, digest minimization, version immutability, and retention rules.
- [PRIVACY.md](./security-and-compliance/PRIVACY.md) — Privacy-by-design controls aligned with NDPA 2023 expectations.
- [RISK_REGISTER.md](./security-and-compliance/RISK_REGISTER.md) — Technical & operational residual-risk tracker (`RHQ-R01`–`RHQ-R08`).

### 3. [Governance & Project (`docs/governance-and-project/`)](./governance-and-project/)
- [charter.md](./governance-and-project/charter.md) — Group 2 Capstone summary (canonical root file at [`/charter.md`](../charter.md)).
- [GOVERNANCE.md](./governance-and-project/GOVERNANCE.md) — Team roles, application/repo Separation of Duties, and hygiene controls.
- [PROJECT_STATUS.md](./governance-and-project/PROJECT_STATUS.md) — Completed engineering milestones and remaining deployment/capstone package tracks.
- [PRODUCTION_ASSURANCE.md](./governance-and-project/PRODUCTION_ASSURANCE.md) — Pre-live readiness gate before handling real institutional data.
- [PRODUCTION_ROADMAP.md](./governance-and-project/PRODUCTION_ROADMAP.md) — Phased implementation, cloud provisioning, and post-capstone roadmap.
- [CHANGELOG.md](./governance-and-project/CHANGELOG.md) — Engineering release history (`v0.1.0`–`v0.4.0`).
- [CONTRIBUTING.md](./governance-and-project/CONTRIBUTING.md) — Branching rules, invariant guardrails, and pre-PR checks.
- [CODE_OF_CONDUCT.md](./governance-and-project/CODE_OF_CONDUCT.md) — Group 2 collaboration standards.
- [SUPPORT.md](./governance-and-project/SUPPORT.md) — Issue reporting and synthetic troubleshooting guide.

### 4. [Operations & Engineering (`docs/operations-and-engineering/`)](./operations-and-engineering/)
- [DEVELOPMENT.md](./operations-and-engineering/DEVELOPMENT.md) — Local setup, PostgreSQL seeding (`seed.py`), and seeded PayBridge NG evaluation personas.
- [TESTING.md](./operations-and-engineering/TESTING.md) — Automated verification layers (`py_compile`, auth, GRC invariants, reporting parity, DB/storage tests, Next.js build).
- [DEPLOYMENT.md](./operations-and-engineering/DEPLOYMENT.md) — Cloudflare, Vercel/Next.js, FastAPI, PostgreSQL, and Cloudflare R2/S3 production blueprint.
- [DISASTER_RECOVERY.md](./operations-and-engineering/DISASTER_RECOVERY.md) — PostgreSQL + object storage recovery runbook.
- [WORKFLOW_AND_GIT.md](./operations-and-engineering/WORKFLOW_AND_GIT.md) — Git discipline and December 15, 2026 submission readiness rules.
- [AI_AGENT_PROTOCOL.md](./operations-and-engineering/AI_AGENT_PROTOCOL.md) — Agent context, diff discipline, and pre-completion checks.

### 5. [Legal Baselines (`docs/legal/`)](./legal/)
- [PRIVACY_NOTICE.md](./legal/PRIVACY_NOTICE.md) — RemediateHQ / PayBridge NG synthetic privacy notice & NDPA 2023 production requirements.
- [COOKIE_NOTICE.md](./legal/COOKIE_NOTICE.md) — `rhq_session` (`24h`/`12h`), `rhq_oauth_state`, Cloudflare Turnstile, and theme preference notice.
- [TERMS_AND_CONDITIONS.md](./legal/TERMS_AND_CONDITIONS.md) — Evaluation scope, acceptable use, and non-certification assurance terms.
- [DEPLOYMENT_LEGAL_CHECKLIST.md](./legal/DEPLOYMENT_LEGAL_CHECKLIST.md) — Pre-production NDPA 2023, CBN, SoD, and private storage sign-off checklist.

### 6. [Raw Design Specifications (`docs/specs/`)](./specs/)
- Initial architectural notes and capstone briefing drafts.

---

> *Companion Root Compatibility Files:* [`docs/charter.md`](./charter.md), [`docs/ARCHITECTURE.md`](./ARCHITECTURE.md), [`docs/DESIGN_AND_STRUCTURE.md`](./DESIGN_AND_STRUCTURE.md), [`docs/DATABASE_AND_API.md`](./DATABASE_AND_API.md), and [`docs/SECURITY_AND_AUTH.md`](./SECURITY_AND_AUTH.md) remain synchronized at `docs/` root for [GEMINI.md](../GEMINI.md) toolchain references.
