-- Idempotent create-only migration (no ALTER/rename/copy)
PRAGMA foreign_keys=OFF;
PRAGMA journal_mode=WAL;

SAVEPOINT migrate;

-- tb_worklist with ONLY the columns you logged
CREATE TABLE IF NOT EXISTS tb_worklist (
  id                TEXT PRIMARY KEY,
  patient_name      TEXT,
  patient_id        TEXT,
  patient_age       TEXT,
  patient_sex       TEXT,
  study_date        TEXT,
  study_number      TEXT,
  study_description TEXT,
  number_of_series  INTEGER,
  number_of_images  INTEGER,
  ascension_number  TEXT,
  modality          TEXT,
  anatomy           TEXT,
  referring_physician TEXT,
  reporting_doctor  TEXT,
  institution_name  TEXT,
  status            TEXT,
  device_id         TEXT,
  type              TEXT,
  assigned_at       TEXT,
  router_id         TEXT,
  assigned_to       TEXT,
  assigned_by       TEXT,
  is_deleted        INTEGER NOT NULL DEFAULT 0,
  created_at        TEXT,
  updated_at        TEXT,
  pacs_sync_status  TEXT,
  study_date_val    TEXT,
  study_uuid        TEXT,
  series            TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(series)),
  hospital_name     TEXT,
  hospital_address  TEXT,
  dicom_data        TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(dicom_data)),
  external_id       TEXT
);

-- helpful indexes
CREATE INDEX IF NOT EXISTS idx_worklist_status      ON tb_worklist(status);
CREATE INDEX IF NOT EXISTS idx_worklist_study_date  ON tb_worklist(study_date);
CREATE INDEX IF NOT EXISTS idx_worklist_router      ON tb_worklist(router_id);

-- keep updated_at fresh if caller forgets to set it
DROP TRIGGER IF EXISTS trg_tb_worklist_touch_updated_at;
CREATE TRIGGER trg_tb_worklist_touch_updated_at
AFTER UPDATE ON tb_worklist
FOR EACH ROW
WHEN NEW.updated_at <= OLD.updated_at
BEGIN
  UPDATE tb_worklist SET updated_at = datetime('now') WHERE id = OLD.id;
END;

-- local MWL status table (separate from worklist)
CREATE TABLE IF NOT EXISTS tb_mwl_status (
  id             TEXT PRIMARY KEY,          -- corresponds to tb_worklist.id
  mwl_created    INTEGER NOT NULL DEFAULT 0,
  mwl_created_at TEXT,
  retry_count    INTEGER NOT NULL DEFAULT 0,
  last_error     TEXT
);

CREATE INDEX IF NOT EXISTS idx_mwl_created ON tb_mwl_status(mwl_created);

RELEASE migrate;
PRAGMA foreign_keys=ON;
