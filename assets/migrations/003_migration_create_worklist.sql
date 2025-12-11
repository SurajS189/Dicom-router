/**
 * @file  [003_migration_create_worklist.sql]
 * @description MWL functional tables
 * @author Quest-Global
 */

-- Idempotent create-only migration (no ALTER/rename/copy)
PRAGMA foreign_keys=OFF;
PRAGMA journal_mode=WAL;

SAVEPOINT migrate;

-- tb_worklist with ONLY the columns you logged
CREATE TABLE IF NOT EXISTS tb_worklist (
  id                        TEXT PRIMARY KEY,
  patient_name              TEXT CHECK (length(patient_name) <= 100),
  patient_id                TEXT,
  patient_age               TEXT,
  patient_sex               TEXT CHECK (patient_sex IN ('M', 'F', 'O')),
  study_date                TEXT,
  study_number              TEXT CHECK (length(study_number) <= 255),
  study_description         TEXT CHECK (length(study_description) <= 1024),
  modality                  TEXT CHECK (length(modality) <= 100),
  anatomy                   TEXT CHECK (length(anatomy) <= 250),
  reporting_doctor          TEXT CHECK (length(reporting_doctor) <= 100),
  institution_name          TEXT CHECK (length(institution_name) <= 100),
  is_deleted                BOOLEAN NOT NULL DEFAULT 0 CHECK (is_deleted IN (0, 1)),
  created_at                TEXT DEFAULT (datetime('now')),
  updated_at                TEXT DEFAULT (datetime('now')),
  pacs_sync_status          TEXT CHECK (length(pacs_sync_status) <= 10),
  study_uuid                TEXT CHECK (length(study_uuid) <= 150),
  visit_id                  TEXT,
  router_id                 TEXT,
  innovxcare_id             TEXT,
  external_id               TEXT,
  source                    TEXT CHECK (length(source) <= 100),
  transfer_status           TEXT CHECK (length(transfer_status) <= 100)
);


-- helpful indexes
CREATE INDEX IF NOT EXISTS idx_worklist_status
ON tb_worklist(pacs_sync_status);

CREATE UNIQUE INDEX IF NOT EXISTS idx_worklist_innovxcare_id
ON tb_worklist(innovxcare_id)
WHERE innovxcare_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_tb_worklist_unique_external_id
ON tb_worklist(external_id)
WHERE external_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_tb_worklist_created_at ON tb_worklist(created_at);

-- keep updated_at fresh if caller forgets to set it
DROP TRIGGER IF EXISTS trg_tb_worklist_touch_updated_at;
CREATE TRIGGER trg_tb_worklist_touch_updated_at
AFTER UPDATE ON tb_worklist
FOR EACH ROW
WHEN NEW.updated_at <= OLD.updated_at OR NEW.updated_at IS NULL
BEGIN
  UPDATE tb_worklist SET updated_at = datetime('now') WHERE id = OLD.id;
END;

-- local MWL status table (separate from worklist)
CREATE TABLE IF NOT EXISTS tb_mwl_status (
  id             TEXT PRIMARY KEY,          -- corresponds to tb_worklist.id
  mwl_created    BOOLEAN NOT NULL DEFAULT 0,
  mwl_created_at TEXT DEFAULT (datetime('now')),
  retry_count    BOOLEAN NOT NULL DEFAULT 0,
  last_error     TEXT
);

CREATE INDEX IF NOT EXISTS idx_mwl_created ON tb_mwl_status(mwl_created);

RELEASE migrate;
PRAGMA foreign_keys=ON;
