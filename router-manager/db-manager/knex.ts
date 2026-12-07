/**
 * @file knex.ts
 * @description  Knex configuration for a local SQLite database.
 *
 * @author Quest-Global
 */
import Knex from 'knex';
import path from 'path';
import fs from 'fs';
import { getDataDir } from './utilities/path';
import { CONSTANT, loggerService } from '../utilities';
import { inspect } from 'util';

const isPackaged = typeof (process as any).pkg !== 'undefined';
const BASE_DIR = isPackaged
    ? path.resolve(__dirname, '..') // when packaged with `pkg`
    : path.resolve(__dirname, '../..');
const MIGRATIONS_DIR = path.join(BASE_DIR, CONSTANT.LOCAL_DB.MIGRATION_DIR_NAME);

const DB_DIR = getDataDir(CONSTANT.LOCAL_DB.DEFAULT_DIR_NAME);
const DB_PATH = path.join(DB_DIR, `${CONSTANT.LOCAL_DB.NAME}.sqlite`);

const knex = Knex({
    client: 'sqlite3',
    connection: {
        filename: DB_PATH,
    },
    useNullAsDefault: true,
    pool: {
        min: 1,
        max: 5,
        afterCreate: (conn: any, done: any) => {
            conn.run('PRAGMA foreign_keys = ON');
            // R-10 (R1-5804): zero freed pages on delete/update so removed patient data does not stay in the file.
            conn.run('PRAGMA secure_delete = ON');
            conn.run('PRAGMA journal_mode = WAL');
            conn.run('PRAGMA synchronous = NORMAL');
            conn.run('PRAGMA busy_timeout = 5000');
            conn.run('PRAGMA wal_autocheckpoint = 1000', done);
        },
    },
});

/**
 * Initializes database and runs pending migrations
 */
export async function initDb(): Promise<void> {
    try {
        if (!fs.existsSync(DB_DIR)) {
            fs.mkdirSync(DB_DIR, { recursive: true });
        }

        loggerService.info('Checking for pending database migrations...');

        const [batchNo, log] = await knex.migrate.latest({
            directory: MIGRATIONS_DIR,
        });

        if (log.length === 0) {
            loggerService.info('Local Router SQLite Database is already up to date. No migrations to apply.');
        } else {
            loggerService.info(`Successfully applied ${log.length} migrations in batch ${batchNo}:`);
            log.forEach((file: string) => loggerService.info(`  - ${file}`));
        }

        loggerService.info(`DB connection established. Path: ${DB_PATH}`);

    } catch (error) {
        loggerService.error(`Failed to initialize database or apply migrations: ${inspect(error)}`);
        throw error; // Re-throw to prevent app from starting with a broken DB
    }
}

export default knex;
