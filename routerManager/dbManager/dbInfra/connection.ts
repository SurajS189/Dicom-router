/**
 * @file  [connection.ts]
 * @description Helps in the database connections.
 * @author Quest-Global
 */

import 'dotenv/config';
import fs from 'fs/promises';
import path from 'path';
import sqlite3 from 'sqlite3';
import { open, Database } from 'sqlite';
import { getDataDir } from './path';

const dataDir = getDataDir('ixc-dicom-router-app');
export const dbPath = path.join(dataDir, 'local_worklist.sqlite');

let _db: Database<sqlite3.Database, sqlite3.Statement> | null = null;

export async function getDb(): Promise<Database<sqlite3.Database, sqlite3.Statement>> {
    if (_db) return _db;

    // Ensure data directory exists
    await fs.mkdir(dataDir, { recursive: true });

    _db = await open({
        filename: dbPath,
        driver: sqlite3.Database
    });

    await _db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA synchronous = NORMAL;  -- FULL is safer, slower
    PRAGMA busy_timeout = 5000;   -- wait up to 5s when locked
  `);

    return _db;
}
