-- RemediateHQ PostgreSQL Schema (GRC208 Capstone — PayBridge NG)
-- Includes 9 relational tables enforcing strict session retention, decoupled
-- evidence vs. effectiveness, immutable version stacks, and append-only audit logs.

-- 1. USERS & ROLES
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(255) UNIQUE NOT NULL,
  full_name VARCHAR(150) NOT NULL,
  role VARCHAR(40) NOT NULL CHECK (
    role IN ('CONTROL_OWNER', 'EVIDENCE_REVIEWER', 'READ_ONLY_AUDITOR', 'ADMIN', 'SUPER_ADMIN')
  ),
  domain_specialty VARCHAR(80),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sound_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  email_login_alerts BOOLEAN NOT NULL DEFAULT TRUE,
  email_task_alerts BOOLEAN NOT NULL DEFAULT TRUE,
  admin_presence_banners BOOLEAN NOT NULL DEFAULT TRUE,
  requires_passkey_enrollment BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Idempotent upgrade for databases created before user/account settings
ALTER TABLE users ADD COLUMN IF NOT EXISTS sound_enabled BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_login_alerts BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_task_alerts BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_presence_banners BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS requires_passkey_enrollment BOOLEAN NOT NULL DEFAULT FALSE;

-- 2. STRICT SESSION RETENTION (24h Consumer/User vs 12h Admin/Super-Admin)
CREATE TABLE IF NOT EXISTS user_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash VARCHAR(255) UNIQUE NOT NULL,
  auth_provider VARCHAR(30) NOT NULL CHECK (auth_provider IN ('EMAIL_OTP', 'PASSKEY')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  -- Last Cloudflare Turnstile check (sign-in or resume); session locks after 20m (user) / 30m (admin)
  verified_at TIMESTAMPTZ,
  last_seen_at TIMESTAMPTZ,
  current_route VARCHAR(120),
  current_activity VARCHAR(160),
  worked_seconds INT NOT NULL DEFAULT 0,
  client_ip VARCHAR(64),
  user_agent VARCHAR(255)
);

-- Idempotent upgrades for existing databases
ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;
ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ;
ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS current_route VARCHAR(120);
ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS current_activity VARCHAR(160);
ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS worked_seconds INT NOT NULL DEFAULT 0;
ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS client_ip VARCHAR(64);
ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS user_agent VARCHAR(255);

-- 3. PASSWORDLESS EMAIL OTP TOKENS
CREATE TABLE IF NOT EXISTS otp_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(255) NOT NULL,
  code_hash VARCHAR(255) NOT NULL,
  attempts INT NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3B. PASSWORDLESS FIDO2 / WEBAUTHN PASSKEYS
CREATE TABLE IF NOT EXISTS user_passkeys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  credential_id VARCHAR(512) UNIQUE NOT NULL,
  public_key_cose TEXT NOT NULL,
  sign_count INT NOT NULL DEFAULT 0,
  device_name VARCHAR(120) NOT NULL DEFAULT 'Security Passkey',
  transports VARCHAR(160),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_used_at TIMESTAMPTZ
);

-- 4. SECURITY CONTROLS CATALOGUE (Min 15 Controls)
CREATE TABLE IF NOT EXISTS controls (
  id VARCHAR(20) PRIMARY KEY,
  title VARCHAR(200) NOT NULL,
  domain VARCHAR(80) NOT NULL,
  objective TEXT NOT NULL,
  owner_id UUID NOT NULL REFERENCES users(id),
  review_frequency VARCHAR(40) NOT NULL,
  regulatory_reference VARCHAR(200) NOT NULL,
  nist_csf_code VARCHAR(30) NOT NULL,
  nist_mapping_explanation TEXT NOT NULL,
  evidence_status VARCHAR(30) NOT NULL DEFAULT 'Requested',
  effectiveness_status VARCHAR(30) NOT NULL DEFAULT 'Not Assessed'
    CHECK (effectiveness_status IN ('Not Assessed', 'Effective', 'Ineffective')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. EVIDENCE REQUESTS & MULTI-MODAL ITEMS (Min 25 Entries)
CREATE TABLE IF NOT EXISTS evidence_items (
  id VARCHAR(20) PRIMARY KEY,
  control_id VARCHAR(20) NOT NULL REFERENCES controls(id),
  title VARCHAR(200) NOT NULL,
  description TEXT NOT NULL,
  assessment_period VARCHAR(30) NOT NULL,
  requested_by UUID NOT NULL REFERENCES users(id),
  owner_id UUID NOT NULL REFERENCES users(id),
  due_date DATE NOT NULL,
  expiry_date DATE,
  status VARCHAR(30) NOT NULL DEFAULT 'Requested'
    CHECK (status IN ('Requested', 'Submitted', 'Under Review', 'Accepted', 'Rejected', 'Expired')),
  current_version INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. IMMUTABLE EVIDENCE VERSION HISTORY (Retains v1 when v2 replaces it)
CREATE TABLE IF NOT EXISTS evidence_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  evidence_id VARCHAR(20) NOT NULL REFERENCES evidence_items(id),
  version_number INT NOT NULL,
  submission_type VARCHAR(30) NOT NULL CHECK (submission_type IN ('ENTRY', 'ATTACHMENT', 'LINK', 'MULTI')),
  entry_notes TEXT,
  external_link TEXT,
  storage_key VARCHAR(255),
  original_filename VARCHAR(255),
  submitted_by UUID NOT NULL REFERENCES users(id),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  review_decision VARCHAR(20) CHECK (review_decision IN ('Accepted', 'Rejected')),
  reviewer_id UUID REFERENCES users(id),
  reviewer_comment TEXT,
  reviewed_at TIMESTAMPTZ
);

-- 7. CONTROL EFFECTIVENESS TESTS (Dedicated Testing Module)
CREATE TABLE IF NOT EXISTS control_tests (
  id VARCHAR(20) PRIMARY KEY,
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
CREATE TABLE IF NOT EXISTS findings (
  id VARCHAR(20) PRIMARY KEY,
  control_id VARCHAR(20) NOT NULL REFERENCES controls(id),
  control_test_id VARCHAR(20) REFERENCES control_tests(id),
  title VARCHAR(200) NOT NULL,
  severity VARCHAR(20) NOT NULL CHECK (severity IN ('Low', 'Medium', 'High', 'Critical')),
  raised_by UUID NOT NULL REFERENCES users(id),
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
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. APPEND-ONLY IMMUTABLE AUDIT LOG
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES users(id),
  actor_role VARCHAR(40) NOT NULL,
  action VARCHAR(60) NOT NULL,
  target_type VARCHAR(40) NOT NULL,
  target_id VARCHAR(40) NOT NULL,
  summary TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Additive user governance, DPO, and privacy columns (idempotent for existing deployments)
ALTER TABLE users ADD COLUMN IF NOT EXISTS requires_passkey_enrollment BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS compromise_locked BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS compromise_locked_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS compromise_lock_reason VARCHAR(255);
ALTER TABLE users ADD COLUMN IF NOT EXISTS recovery_breakglass_code_hash VARCHAR(255);
ALTER TABLE users ADD COLUMN IF NOT EXISTS recovery_breakglass_expires_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS recovery_breakglass_approved_by UUID;
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_dpo BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS privacy_consent_version VARCHAR(32);
ALTER TABLE users ADD COLUMN IF NOT EXISTS privacy_consent_signed_at TIMESTAMPTZ;

-- 10. FIDO2 / WEBAUTHN PASSKEYS
CREATE TABLE IF NOT EXISTS user_passkeys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  credential_id VARCHAR(512) UNIQUE NOT NULL,
  public_key_pem TEXT NOT NULL,
  sign_count INTEGER NOT NULL DEFAULT 0,
  device_label VARCHAR(120) NOT NULL DEFAULT 'Platform Passkey',
  transports VARCHAR(255),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_used_at TIMESTAMPTZ
);

-- 11. SINGLE-USE HASHED RECOVERY CODES
CREATE TABLE IF NOT EXISTS user_recovery_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash VARCHAR(255) NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. ANTI-SPAM INTERNAL MESSAGES
CREATE TABLE IF NOT EXISTS internal_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject VARCHAR(160) NOT NULL,
  body TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. UNIFIED CONTACT ALIASES (@paybridge.ng -> real email relay)
CREATE TABLE IF NOT EXISTS user_contact_aliases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  primary_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  alias_email VARCHAR(255) UNIQUE NOT NULL,
  alias_label VARCHAR(120),
  linked_by_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 14. ADMIN COMMAND ROOM CHAT & PINNED NOTES
CREATE TABLE IF NOT EXISTS admin_room_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message_type VARCHAR(24) NOT NULL DEFAULT 'CHAT',
  content TEXT NOT NULL,
  related_case_id VARCHAR(40),
  is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  pinned_by_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 15. NDPA 2023 & GDPR SIGNED DATA USE & PRIVACY CONSENTS
CREATE TABLE IF NOT EXISTS user_privacy_consents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  agreement_version VARCHAR(32) NOT NULL,
  signed_name VARCHAR(150) NOT NULL,
  accepted_data_processing BOOLEAN NOT NULL DEFAULT TRUE,
  accepted_confidentiality BOOLEAN NOT NULL DEFAULT TRUE,
  accepted_data_rights BOOLEAN NOT NULL DEFAULT TRUE,
  ip_hash VARCHAR(128),
  user_agent VARCHAR(255),
  signed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 16. DSAR DATA EXPORT & ERASURE REQUESTS (7-DAY RELEASE + DAILY REMINDERS)
CREATE TABLE IF NOT EXISTS dsar_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_type VARCHAR(32) NOT NULL DEFAULT 'DATA_EXPORT',
  status VARCHAR(32) NOT NULL DEFAULT 'PENDING_APPROVAL',
  verified_method VARCHAR(32) NOT NULL DEFAULT 'PASSKEY_SESSION',
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  approved_by_id UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  rejection_reason TEXT,
  release_expires_at TIMESTAMPTZ,
  downloaded_at TIMESTAMPTZ,
  reminder_count INTEGER NOT NULL DEFAULT 0,
  last_reminder_at TIMESTAMPTZ
);

-- 17. SELF-SERVICE ROLE UPGRADE / GRC ACCESS REQUESTS
CREATE TABLE IF NOT EXISTS role_upgrade_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  current_role VARCHAR(40) NOT NULL,
  requested_role VARCHAR(40) NOT NULL,
  justification TEXT NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'PENDING',
  decided_by_id UUID REFERENCES users(id) ON DELETE SET NULL,
  decision_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  decided_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS break_glass_requests (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    user_email VARCHAR(255) NOT NULL,
    user_name VARCHAR(140) NOT NULL,
    user_role VARCHAR(40) NOT NULL,
    reason TEXT,
    client_ip VARCHAR(64),
    device_label VARCHAR(120),
    status VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    decided_by_id UUID REFERENCES users(id) ON DELETE SET NULL,
    decided_by_email VARCHAR(255),
    decision_note TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    decided_at TIMESTAMPTZ
);

-- In production migrations, enforce immutability for the application DB role:
-- REVOKE UPDATE, DELETE ON audit_logs FROM app_user;
