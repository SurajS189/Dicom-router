/**
 * @file  [006_migration_worklist_table_update.sql]
 * @description Add source and transfer_status to tb_worklist
 * @author Quest-Global
 */

PRAGMA foreign_keys=OFF;
PRAGMA journal_mode=WAL;

SAVEPOINT migrate;

ALTER TABLE tb_worklist
ADD COLUMN source
TEXT CHECK (length(source) <= 100);

ALTER TABLE tb_worklist
ADD COLUMN transfer_status
TEXT CHECK (length(transfer_status) <= 20);

RELEASE migrate;
PRAGMA foreign_keys = ON;
