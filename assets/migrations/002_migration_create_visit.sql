/**
 * @file  [002_migration_create_visit.sql]
 * @description table for visit
 * @author Quest-Global
 */

PRAGMA foreign_keys = OFF;
PRAGMA journal_mode = WAL;

SAVEPOINT migrate;

CREATE TABLE IF NOT EXISTS tb_visit (
  id                        TEXT PRIMARY KEY,
  status                    TEXT CHECK (length(status) <= 10),
  patient_id                TEXT,
  innovxcare_id             TEXT,
  external_id               TEXT,
  is_active                 BOOLEAN NOT NULL DEFAULT 1,
  created_at                TEXT DEFAULT (datetime('now')),
  updated_at                TEXT DEFAULT (datetime('now')),

  FOREIGN KEY (patient_id) REFERENCES tb_patient(id) ON DELETE CASCADE
);

-- indexes for performance
CREATE UNIQUE INDEX IF NOT EXISTS idx_tb_visit_innovxcare_id
ON tb_visit(innovxcare_id)
WHERE innovxcare_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_tb_visit_unique_external_id
ON tb_visit(external_id)
WHERE external_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_tb_visit_created_at ON tb_visit(created_at);

-- Trigger to auto-update `updated_at` on row update
DROP TRIGGER IF EXISTS trg_tb_visit_touch_updated_at;
CREATE TRIGGER trg_tb_visit_touch_updated_at
AFTER UPDATE ON tb_visit
FOR EACH ROW
WHEN NEW.updated_at = OLD.updated_at
BEGIN
  UPDATE tb_visit SET updated_at = datetime('now') WHERE id = OLD.id;
END;

RELEASE migrate;
PRAGMA foreign_keys = ON;
