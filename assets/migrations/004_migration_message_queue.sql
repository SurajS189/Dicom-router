/**
 * @file  [004_migration_message_queue.sql]
 * @description message queue functional tables
 * @author Quest-Global
 */

-- Idempotent create-only migration (no ALTER/rename/copy)
PRAGMA foreign_keys=OFF;
PRAGMA journal_mode=WAL;

SAVEPOINT migrate;

-- tb_message_queue with ONLY the columns you logged
CREATE TABLE IF NOT EXISTS tb_message_queue (
    id                          TEXT PRIMARY KEY,
    queue_name                  TEXT NOT NULL,
    payload                     TEXT NOT NULL,
    status                      TEXT DEFAULT 0, 
    retry_count                 INTEGER DEFAULT 0,
    error_message               TEXT,
    priority                    INTEGER DEFAULT 0,
    created_at                  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at                  DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- helpful indexes
CREATE INDEX IF NOT EXISTS idx_tb_message_queue_name
ON tb_message_queue(queue_name);

CREATE INDEX IF NOT EXISTS idx_tb_message_queue_status ON tb_message_queue(status);
CREATE INDEX IF NOT EXISTS idx_tb_message_queue_priority ON tb_message_queue(priority DESC);
CREATE INDEX IF NOT EXISTS iidx_tb_message_queue_created_at ON tb_message_queue(created_at);

-- keep updated_at fresh if caller forgets to set it
DROP TRIGGER IF EXISTS trg_tb_message_queue_touch_updated_at;
CREATE TRIGGER trg_tb_message_queue_touch_updated_at
AFTER UPDATE ON tb_message_queue
FOR EACH ROW
WHEN NEW.updated_at <= OLD.updated_at OR NEW.updated_at IS NULL
BEGIN
  UPDATE tb_message_queue SET updated_at = datetime('now') WHERE id = OLD.id;
END;

RELEASE migrate;
PRAGMA foreign_keys=ON;
