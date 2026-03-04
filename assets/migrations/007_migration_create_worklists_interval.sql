/**
 * @file  [007_migration_create_worklists_interval.sql]
 * @description table to store last worklists fetch timestamp
 * @author Quest Global
 */

PRAGMA foreign_keys = OFF;
PRAGMA journal_mode = WAL;

SAVEPOINT migrate;

CREATE TABLE IF NOT EXISTS worklists_interval (
  id              TEXT PRIMARY KEY,
  interval_name   TEXT UNIQUE,
  last_fetched_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at      TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Trigger to auto-update updated_at on modification
DROP TRIGGER IF EXISTS trg_worklists_interval_touch_updated_at;
CREATE TRIGGER trg_worklists_interval_touch_updated_at
AFTER UPDATE ON worklists_interval
FOR EACH ROW
WHEN NEW.updated_at = OLD.updated_at
BEGIN
  UPDATE worklists_interval
  SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  WHERE id = OLD.id;
END;

RELEASE migrate;
PRAGMA foreign_keys = ON;
