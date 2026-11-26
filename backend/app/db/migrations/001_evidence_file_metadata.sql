-- Adds uploaded-file metadata and a version uniqueness guarantee to an EXISTING database.
-- (Fresh databases get these from schema.sql / SQLAlchemy create_all.) Safe to re-run.
ALTER TABLE evidence_versions ADD COLUMN IF NOT EXISTS content_type VARCHAR(120);
ALTER TABLE evidence_versions ADD COLUMN IF NOT EXISTS size_bytes BIGINT;
ALTER TABLE evidence_versions ADD COLUMN IF NOT EXISTS sha256_digest VARCHAR(64);
ALTER TABLE evidence_versions ADD COLUMN IF NOT EXISTS storage_backend VARCHAR(20);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_evidence_version') THEN
    ALTER TABLE evidence_versions ADD CONSTRAINT uq_evidence_version UNIQUE (evidence_id, version_number);
  END IF;
END $$;
