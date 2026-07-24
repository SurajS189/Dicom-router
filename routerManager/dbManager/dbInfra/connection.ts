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
import { CONSTANT } from '../../utilities';

const dataDir = getDataDir(CONSTANT.LOCAL_DB.DEFAULT_DIR_NAME);
export const dbPath = path.join(dataDir, `${CONSTANT.LOCAL_DB.NAME}.sqlite`);

let _db: Database<sqlite3.Database, sqlite3.Statement> | null = null;
let dbInitPromise: Promise<Database<sqlite3.Database, sqlite3.Statement>> | null = null;

/**
 * Opens and returns a singleton SQLite database instance.
 * Ensures the data directory exists, and applies PRAGMA optimizations.
 *
 * @returns {Promise<Database>} A promise resolving to the SQLite database instance.
 */
export async function getDb(): Promise<Database<sqlite3.Database, sqlite3.Statement>> {
    if (_db) return _db;
    if (dbInitPromise) return dbInitPromise;

    // Prevent multiple concurrent initializations
    dbInitPromise = (async() => {
    // Ensure the data directory exists
        await fs.mkdir(dataDir, { recursive: true });

        const db = await open({
            filename: dbPath,
            driver: sqlite3.Database
        });

        await db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      PRAGMA synchronous = NORMAL;  -- FULL is safer but slower
      PRAGMA busy_timeout = 5000;   -- wait up to 5s when locked
    `);

        _db = db;
        return _db;
    })();

    return dbInitPromise;
}
