/**
 * @file  [005_migration_create_report_interval.sql]
 * @description table to store last report fetch timestamp
 * @author Quest Global
 */

PRAGMA foreign_keys = OFF;
PRAGMA journal_mode = WAL;

SAVEPOINT migrate;

CREATE TABLE IF NOT EXISTS report_interval (
  id              TEXT PRIMARY KEY,
  interval_name   TEXT UNIQUE,
  last_fetched_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at      TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Trigger to auto-update updated_at on modification
DROP TRIGGER IF EXISTS trg_report_fetch_interval_touch_updated_at;
CREATE TRIGGER trg_report_fetch_interval_touch_updated_at
AFTER UPDATE ON report_interval
FOR EACH ROW
WHEN NEW.updated_at = OLD.updated_at
BEGIN
  UPDATE report_interval
  SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  WHERE id = OLD.id;
END;

RELEASE migrate;
PRAGMA foreign_keys = ON;
