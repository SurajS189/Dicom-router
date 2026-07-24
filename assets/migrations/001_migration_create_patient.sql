/**
 * @file  [001_migration_create_patient.sql]
 * @description Table for patient
 * @author Quest-Global
 */

PRAGMA foreign_keys = OFF;
PRAGMA journal_mode = WAL;

SAVEPOINT migrate;

CREATE TABLE IF NOT EXISTS tb_patient (
  id                        TEXT PRIMARY KEY,
  name                      TEXT CHECK (length(name) <= 100),
  email                     TEXT CHECK (length(email) <= 254),
  address                   TEXT CHECK (length(address) <= 200),
  phone                     TEXT CHECK (length(phone) <= 15),
  gender                    TEXT CHECK (length(gender) <= 5),
  dob                       TEXT,
  emergency_contact         TEXT CHECK (length(emergency_contact) <= 15),
  aadhaar_no                TEXT CHECK (aadhaar_no IS NULL OR length(aadhaar_no) = 12),
  innovxcare_id             TEXT,
  external_id               TEXT,
  is_active                 BOOLEAN NOT NULL DEFAULT 1,
  created_at                TEXT DEFAULT (datetime('now')),
  updated_at                TEXT DEFAULT (datetime('now'))
);

-- indexes for performance
CREATE UNIQUE INDEX IF NOT EXISTS idx_tb_patient_innovxcare_id
ON tb_patient(innovxcare_id)
WHERE innovxcare_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_tb_patient_unique_external_id
ON tb_patient(external_id)
WHERE external_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_tb_patient_created_at ON tb_patient(created_at);

DROP TRIGGER IF EXISTS trg_tb_patient_touch_updated_at;
CREATE TRIGGER trg_tb_patient_touch_updated_at
AFTER UPDATE ON tb_patient
FOR EACH ROW
WHEN NEW.updated_at = OLD.updated_at
BEGIN
  UPDATE tb_patient SET updated_at = datetime('now') WHERE id = OLD.id;
END;

RELEASE migrate;
PRAGMA foreign_keys = ON;
