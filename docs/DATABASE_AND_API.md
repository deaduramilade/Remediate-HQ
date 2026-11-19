# Database Schema, Seed Requirements & API Contract — RemediateHQ

See [backend/app/db/schema.sql](../../backend/app/db/schema.sql) for executable PostgreSQL DDL, [backend/app/models/grc.py](../../backend/app/models/grc.py) for SQLAlchemy 2.0 ORM definitions, and [backend/app/schemas/grc.py](../../backend/app/schemas/grc.py) for Pydantic v2 API contracts.

## 1. Core Relational Tables (9 Tables)
1. `users` — Role constraint (`CONTROL_OWNER`, `EVIDENCE_REVIEWER`, `READ_ONLY_AUDITOR`, `ADMIN`, `SUPER_ADMIN`) & domain specialty.
2. `user_sessions` — Non-sliding session expiry (`+24h` standard users, `+12h` `ADMIN`/`SUPER_ADMIN`), `token_hash`, `auth_provider`, `revoked_at`.
3. `otp_tokens` — 6-digit passwordless OTPs stored as `SHA-256(otp + server_pepper)` with 10-min TTL and attempt counter.
4. `controls` — Minimum 15 security controls with decoupled `evidence_status` and `effectiveness_status` (`Not Assessed`, `Effective`, `Ineffective`).
5. `evidence_items` — Minimum 25 evidence items across `Requested`, `Submitted`, `Under Review`, `Accepted`, `Rejected`, `Expired`.
6. `evidence_versions` — Immutable version history (`v1`, `v2`, ...) preserving prior uploads and mandatory `reviewer_comment` on rejections.
7. `control_tests` — Dedicated effectiveness testing records (`test_procedure`, `sample_examined`, `expected_result`, `actual_result`, `conclusion`).
8. `findings` — Minimum 8 audit findings & CAPAs supporting `Open`, `Remediation Submitted`, `Closed`, `Reopened` plus verification attribution.
9. `audit_logs` — Append-only immutable trail (`REVOKE UPDATE, DELETE ON audit_logs FROM app_user;`).

---

## 2. Core REST API Endpoints

### Auth & Session Management
* `POST /api/auth/otp/request` — Validates Cloudflare Turnstile token, generates 6-digit OTP (10m TTL), sends email.
* `POST /api/auth/otp/verify` — Verifies OTP, creates session (`expires_at = +12h` for `ADMIN`/`SUPER_ADMIN`, `+24h` for standard users), sets `HttpOnly` cookie.
* `GET /api/auth/oauth/{provider}` & `/callback` — Google & Microsoft OAuth 2.0 / OIDC login & sign-up.
* `POST /api/auth/logout` — Revokes active session immediately.

### Intake, Auto-Routing & Controls
* `POST /api/cases/intake` — Multi-modal intake (structured entry + file upload + link); runs **Auto-Assignment Algorithm**, emails **all Admins & Super-Admins**, and emails + pins task for the **Designated Owner**.
* `GET /api/controls` & `POST /api/controls` — List/filter controls; create control with NIST CSF 2.0 mapping.

### Evidence & Review Workflow
* `POST /api/evidence/requests` — Reviewer creates evidence request (description, period, deadline) and notifies Owner.
* `POST /api/evidence/{id}/submissions` — Owner uploads entry, attachment, and/or link as `v(n+1)` without deleting prior versions.
* `POST /api/evidence/{id}/review` — Reviewer submits `Accepted` or `Rejected` (rejects with `400` if `reviewer_comment` is empty; rejects with `403` if `current_user.id == owner_id`).
* `GET /api/evidence/{id}/versions/{versionId}/download` — Checks authorization and returns short-lived signed download URL (returns `403` for unauthorized users and logs `ATTACHMENT_ACCESS_DENIED`).

### Dedicated Control Testing & Findings (CAPA)
* `POST /api/testing` — Records effectiveness test and updates `controls.effectiveness_status` (blocks self-testing with `403`).
* `POST /api/findings` — Creates finding linked to control and failed test.
* `POST /api/findings/{id}/remediate` — Owner submits corrective action proof and link.
* `POST /api/findings/{id}/verify` — Authorized reviewer verifies and closes finding (`403` if `current_user.id == owner_id`) and **automatically emails the original submitter with the completed solution**.
* `POST /api/findings/{id}/reopen` — Authorized reviewer reopens finding with mandatory `reopen_reason`.

### Reporting, Audit Trail & Admin/Super-Admin
* `GET /api/reports/summary` & `GET /api/reports/export?type=evidence_index|assurance_report&format=csv|pdf`
* `GET /api/audit-logs`
* `PATCH /api/admin/tasks/{id}/assign` — Admin override of auto-assigned owner.
* `PATCH /api/super-admin/users/{id}/role` & `DELETE /api/super-admin/sessions/{sessionId}` — Super-Admin role elevation and session kill-switch.

---

## 3. Mandatory GRC208 Demonstration Seed Data Checklist
1. **15+** Security Controls mapped to NIST CSF 2.0 (`Access Management`, `Asset Management`, `Backups`, `Incident Handling`, `Governance`).
2. **25+** Evidence Entries across all lifecycle states.
3. **8+** Audit Findings across `Open`, `Remediation Submitted`, `Closed`, and `Reopened`.
4. **Mandatory Edge Cases:**
   - Expired evidence item (`EV-014`).
   - Rejected submission + replacement (`EV-019` `v1` Rejected + `v2` Submitted, both versions and comments retained).
   - Accepted evidence where control remains `Not Assessed` (`CTL-02`).
   - Overdue CAPA + reopened finding (`FND-04`).
