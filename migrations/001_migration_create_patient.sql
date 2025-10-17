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
  aadhaar_no                TEXT CHECK (length(aadhaar_no) = 12),
  innovxcare_id             TEXT UNIQUE,
  external_id               TEXT UNIQUE,
  is_active                 INTEGER NOT NULL DEFAULT 1,
  created_at                TEXT DEFAULT (datetime('now')),
  updated_at                TEXT DEFAULT (datetime('now'))
);

-- indexes for performance
CREATE INDEX IF NOT EXISTS idx_tb_patient_innovxcare_id   ON tb_patient(innovxcare_id);
CREATE INDEX IF NOT EXISTS idx_tb_patient_external_id     ON tb_patient(external_id);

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
