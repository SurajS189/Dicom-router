/**
 * @file knex-file.ts
 * @description Knex configuration for local SQLite database,
 *              including connection settings and migration directory.
 * @author Quest-Global
 */

import path from 'path';
import { getDataDir } from './router-manager/db-manager/utilities/path';
import { CONSTANT } from './router-manager/utilities';

const DB_DIR = getDataDir(CONSTANT.LOCAL_DB.DEFAULT_DIR_NAME);
const DB_PATH = path.join(DB_DIR, `${CONSTANT.LOCAL_DB.NAME}.sqlite`);

const MIGRATIONS_DIR = path.join(__dirname, CONSTANT.LOCAL_DB.MIGRATION_DIR_NAME);

const config = {
    development: {
        client: 'sqlite3',
        connection: {
            filename: DB_PATH,
        },
        useNullAsDefault: true,
        migrations: {
            directory: MIGRATIONS_DIR,
            extension: 'js',
        },
    },
};

module.exports = config; // required for Knex CLI
