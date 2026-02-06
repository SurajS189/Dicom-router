/**
 * @file  [006_migration_worklist_map_studyinstanceid.sql]
 * @description table to map worklist to study instance (1:1 via study_instance_id)
 * @author Quest Global
 */

PRAGMA foreign_keys = OFF;
PRAGMA journal_mode = WAL;

SAVEPOINT migrate;

CREATE TABLE IF NOT EXISTS tb_worklist_map (
  id                TEXT PRIMARY KEY,
  worklist_id       TEXT NOT NULL,
  study_instance_id TEXT NOT NULL,
  updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

-- enforce one study_instance_id → one worklist_id
CREATE UNIQUE INDEX IF NOT EXISTS idx_tb_worklist_map_study_instance_id
ON tb_worklist_map(study_instance_id);

-- keep updated_at fresh if caller forgets to set it
DROP TRIGGER IF EXISTS trg_tb_worklist_map_touch_updated_at;
CREATE TRIGGER trg_tb_worklist_map_touch_updated_at
AFTER UPDATE ON tb_worklist_map
FOR EACH ROW
WHEN NEW.updated_at <= OLD.updated_at OR NEW.updated_at IS NULL
BEGIN
  UPDATE tb_worklist_map
  SET updated_at = datetime('now')
  WHERE id = OLD.id;
END;

RELEASE migrate;
PRAGMA foreign_keys = ON;
