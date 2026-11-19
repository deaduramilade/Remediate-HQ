# Database Schema, Seed Requirements & API Contract

## 1. PostgreSQL Relational Schema

```sql
-- 1. USERS & ROLES
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(255) UNIQUE NOT NULL,
  full_name VARCHAR(150) NOT NULL,
  role VARCHAR(40) NOT NULL CHECK (
    role IN ('CONTROL_OWNER', 'EVIDENCE_REVIEWER', 'READ_ONLY_AUDITOR', 'ADMIN', 'SUPER_ADMIN')
  ),
  domain_specialty VARCHAR(80), -- e.g. 'Access Management', 'Backups', 'Incident Handling'
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. STRICT SESSION RETENTION (24h Consumer/User vs 12h Admin/Super-Admin)
CREATE TABLE user_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash VARCHAR(255) UNIQUE NOT NULL,
  auth_provider VARCHAR(30) NOT NULL, -- 'EMAIL_OTP' | 'GOOGLE' | 'MICROSOFT'
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL, -- Set strictly at login: +24h for users, +12h for ADMIN/SUPER_ADMIN
  revoked_at TIMESTAMPTZ
);

-- 3. PASSWORDLESS EMAIL OTP TOKENS
CREATE TABLE otp_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(255) NOT NULL,
  code_hash VARCHAR(255) NOT NULL,
  attempts INT DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL, -- created_at + 10 minutes
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. SECURITY CONTROLS CATALOGUE (Min 15 Controls)
CREATE TABLE controls (
  id VARCHAR(20) PRIMARY KEY, -- e.g. 'CTL-01'
  title VARCHAR(200) NOT NULL,
  domain VARCHAR(80) NOT NULL, -- Access Management, Asset Management, Backups, Incident Handling, Governance
  objective TEXT NOT NULL,
  owner_id UUID NOT NULL REFERENCES users(id),
  review_frequency VARCHAR(40) NOT NULL,
  regulatory_reference VARCHAR(200) NOT NULL,
  nist_csf_code VARCHAR(30) NOT NULL, -- e.g. 'PR.AA-03'
  nist_mapping_explanation TEXT NOT NULL,
  evidence_status VARCHAR(30) NOT NULL DEFAULT 'Requested',
  effectiveness_status VARCHAR(30) NOT NULL DEFAULT 'Not Assessed'
    CHECK (effectiveness_status IN ('Not Assessed', 'Effective', 'Ineffective')),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. EVIDENCE REQUESTS & MULTI-MODAL ITEMS (Min 25 Entries)
CREATE TABLE evidence_items (
  id VARCHAR(20) PRIMARY KEY, -- e.g. 'EV-019'
  control_id VARCHAR(20) NOT NULL REFERENCES controls(id),
  title VARCHAR(200) NOT NULL,
  description TEXT NOT NULL,
  assessment_period VARCHAR(30) NOT NULL, -- e.g. 'Q4 2026'
  requested_by UUID NOT NULL REFERENCES users(id),
  owner_id UUID NOT NULL REFERENCES users(id),
  due_date DATE NOT NULL,
  expiry_date DATE,
  status VARCHAR(30) NOT NULL DEFAULT 'Requested'
    CHECK (status IN ('Requested', 'Submitted', 'Under Review', 'Accepted', 'Rejected', 'Expired')),
  current_version INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. IMMUTABLE EVIDENCE VERSION HISTORY (Retains v1 when v2 replaces it)
CREATE TABLE evidence_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  evidence_id VARCHAR(20) NOT NULL REFERENCES evidence_items(id),
  version_number INT NOT NULL,
  submission_type VARCHAR(30) NOT NULL, -- 'ENTRY' | 'ATTACHMENT' | 'LINK' | 'MULTI'
  entry_notes TEXT,
  external_link TEXT,
  storage_key VARCHAR(255), -- Private object storage key (never public URL)
  original_filename VARCHAR(255),
  submitted_by UUID NOT NULL REFERENCES users(id),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  review_decision VARCHAR(20) CHECK (review_decision IN ('Accepted', 'Rejected')),
  reviewer_id UUID REFERENCES users(id),
  reviewer_comment TEXT, -- Mandatory when review_decision = 'Rejected'
  reviewed_at TIMESTAMPTZ
);

-- 7. CONTROL EFFECTIVENESS TESTS (Dedicated Testing Module)
CREATE TABLE control_tests (
  id VARCHAR(20) PRIMARY KEY, -- e.g. 'TST-09'
  control_id VARCHAR(20) NOT NULL REFERENCES controls(id),
  evidence_id VARCHAR(20) REFERENCES evidence_items(id),
  tested_by UUID NOT NULL REFERENCES users(id),
  test_procedure TEXT NOT NULL,
  sample_examined TEXT NOT NULL,
  expected_result TEXT NOT NULL,
  actual_result TEXT NOT NULL,
  conclusion VARCHAR(20) NOT NULL CHECK (conclusion IN ('Effective', 'Ineffective')),
  tested_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. AUDIT FINDINGS & CORRECTIVE ACTIONS / CAPA (Min 8 Findings)
CREATE TABLE findings (
  id VARCHAR(20) PRIMARY KEY, -- e.g. 'FND-04'
  control_id VARCHAR(20) NOT NULL REFERENCES controls(id),
  control_test_id VARCHAR(20) REFERENCES control_tests(id),
  title VARCHAR(200) NOT NULL,
  severity VARCHAR(20) NOT NULL CHECK (severity IN ('Low', 'Medium', 'High', 'Critical')),
  raised_by UUID NOT NULL REFERENCES users(id), -- Original submitter notified upon closure
  owner_id UUID NOT NULL REFERENCES users(id),
  corrective_action_plan TEXT NOT NULL,
  recommendations TEXT,
  due_date DATE NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'Open'
    CHECK (status IN ('Open', 'Remediation Submitted', 'Closed', 'Reopened')),
  remediation_notes TEXT,
  remediation_storage_key VARCHAR(255),
  remediation_link TEXT,
  verified_by UUID REFERENCES users(id),
  reopen_reason TEXT,
  closed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 9. APPEND-ONLY IMMUTABLE AUDIT LOG
CREATE TABLE audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES users(id),
  actor_role VARCHAR(40) NOT NULL,
  action VARCHAR(60) NOT NULL, -- e.g. EVIDENCE_REJECTED, FINDING_REOPENED, ATTACHMENT_403
  target_type VARCHAR(40) NOT NULL,
  target_id VARCHAR(40) NOT NULL,
  summary TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- Database rule: REVOKE UPDATE, DELETE ON audit_logs FROM app_user;
```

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
Ensure the database seed script populates **PayBridge NG** with at least:
* **15** Security Controls mapped to NIST CSF 2.0 (`Access Management`, `Asset Management`, `Backups`, `Incident Handling`, `Governance`).
* **25** Evidence Entries across `Requested`, `Submitted`, `Under Review`, `Accepted`, `Rejected`, and `Expired`.
* **8** Audit Findings across `Open`, `Remediation Submitted`, `Closed`, and `Reopened`.
* **Specific Mandatory Edge Cases:**
  1. At least **1 expired evidence item** (`EV-014`).
  2. At least **1 rejected submission and its replacement** (`EV-019` `v1` Rejected + `v2` Submitted, both versions and comments retained).
  3. At least **1 control with accepted evidence that has not been tested** (`CTL-02` `evidence_status = Accepted`, `effectiveness_status = Not Assessed`).
  4. At least **1 overdue corrective action** (`FND-04`).
  5. At least **1 finding reopened due to inadequate remediation** (`FND-04`).