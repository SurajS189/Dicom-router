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
const MIGRATIONS_DIR = isPackaged ? path.join(BASE_DIR, CONSTANT.LOCAL_DB.MIGRATION_DIR_NAME) : path.join(BASE_DIR, CONSTANT.LOCAL_DB.MIGRATION_DIR_NAME);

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
        max: 1,
        afterCreate: (conn: any, done: any) => {
            conn.run('PRAGMA foreign_keys = ON');
            conn.run('PRAGMA journal_mode = WAL');
            done();
        },
    },
});

/**
 * Initializes database and runs pending migrations
 */
export async function initDb(): Promise<void> {
    if (!fs.existsSync(DB_DIR)) {
        fs.mkdirSync(DB_DIR, { recursive: true });
    }

    await knex.migrate.latest({
        directory: MIGRATIONS_DIR,
    });

    loggerService.info(`Initializing DB ready at: ${inspect(MIGRATIONS_DIR)}`);
}

export default knex;
