/**
 * @file knex.ts
 * @description  Knex configuration for a local SQLite database.
 *
 * @author Quest-Global
 */
import Knex from 'knex';
import path from 'path';
import fs from 'fs';
import { randomUUID } from 'crypto';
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

/**
 * Snapshot a populated database before applying migrations. This covers both
 * current installs and legacy databases with no Knex migration ledger. SQLite's
 * VACUUM INTO produces a consistent snapshot that includes any committed WAL
 * contents, unlike copying only the main database file.
 */
async function snapshotBeforeMigrations(): Promise<string | undefined> {
    const tables = await knex('sqlite_master')
        .select('name')
        .where({ type: 'table' });
    const tableNames = new Set(tables.map((row: { name: string }) => row.name));
    const applicationTables = [...tableNames].filter((name) => !name.startsWith('knex_') && name !== 'sqlite_sequence');
    if (!applicationTables.length) return undefined;

    const files = (await fs.promises.readdir(MIGRATIONS_DIR))
        .filter((name) => /^\d+.*\.js$/.test(name))
        .sort();
    let applied = new Set<string>();
    if (tableNames.has('knex_migrations')) {
        const rows = await knex('knex_migrations').select('name');
        applied = new Set(rows.map((row: { name: string }) => row.name));
    }
    const pendingMigrations = files.filter((name) => !applied.has(name));
    if (!pendingMigrations.length) return undefined;

    const backupDirectory = path.join(DB_DIR, 'backups');
    await fs.promises.mkdir(backupDirectory, { recursive: true, mode: 0o700 });
    const markerPath = path.join(backupDirectory, 'migration-in-progress.json');
    try {
        const previous = JSON.parse(await fs.promises.readFile(markerPath, 'utf8')) as {
            pendingMigrations?: string[];
            backupPath?: string;
        };
        if (JSON.stringify(previous.pendingMigrations) === JSON.stringify(pendingMigrations) &&
            previous.backupPath && fs.existsSync(previous.backupPath)) {
            loggerService.info(`Reusing the pre-migration SQLite backup at ${previous.backupPath}`);
            return markerPath;
        }
    } catch {
        // No valid backup marker exists; create a new snapshot below.
    }

    const backupPath = path.join(backupDirectory, `router-${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID()}.sqlite`);
    const quotedPath = backupPath.replace(/'/g, "''");
    await knex.raw(`VACUUM INTO '${quotedPath}'`);
    await fs.promises.chmod(backupPath, 0o600);
    const markerTemporaryPath = `${markerPath}.${randomUUID()}.tmp`;
    await fs.promises.writeFile(markerTemporaryPath, JSON.stringify({ pendingMigrations, backupPath }), { mode: 0o600 });
    await fs.promises.rename(markerTemporaryPath, markerPath);
    loggerService.info(`Created a pre-migration SQLite backup at ${backupPath}`);
    return markerPath;
}

const SCRUB_NAMES_MIGRATION = '20261217100000_scrub_stored_patient_names';

/** Deletes the snapshot the marker points to. A failure is logged; the migration itself has already succeeded. */
async function removeKeptBackup(markerPath: string): Promise<void> {
    try {
        const { backupPath } = JSON.parse(await fs.promises.readFile(markerPath, 'utf8')) as { backupPath?: string };
        if (backupPath && path.dirname(path.resolve(backupPath)) === path.resolve(path.dirname(markerPath))) {
            await fs.promises.rm(backupPath, { force: true });
            loggerService.info('Removed the pre-migration backup: it was taken before patient names were scrubbed.');
        }
    } catch (error) {
        loggerService.warn(`Could not remove the pre-migration backup: ${inspect(error)}`);
    }
}

/** Keep the newest successful pre-migration snapshot; older copies also contain PHI. */
async function pruneOlderMigrationBackups(markerPath: string): Promise<void> {
    try {
        const backupDirectory = path.dirname(markerPath);
        const marker = JSON.parse(await fs.promises.readFile(markerPath, 'utf8')) as { backupPath?: string };
        const keepPath = marker.backupPath ? path.resolve(marker.backupPath) : '';
        if (!keepPath || path.dirname(keepPath) !== path.resolve(backupDirectory) || !/^router-.*\.sqlite$/.test(path.basename(keepPath))) {
            loggerService.warn('Skipped pruning migration backups because the backup marker is invalid.');
            return;
        }
        const files = (await fs.promises.readdir(backupDirectory)).filter((name) => /^router-.*\.sqlite$/.test(name));
        await Promise.all(files
            .map((name) => path.join(backupDirectory, name))
            .filter((file) => path.resolve(file) !== keepPath)
            .map((file) => fs.promises.rm(file, { force: true })));
    } catch (error) {
        loggerService.warn(`Could not prune older migration backups: ${inspect(error)}`);
    }
}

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

        const backupMarkerPath = await snapshotBeforeMigrations();

        const [batchNo, log] = await knex.migrate.latest({
            directory: MIGRATIONS_DIR,
        });
        if (backupMarkerPath) {
            await pruneOlderMigrationBackups(backupMarkerPath);
            // R1-5804: that snapshot was taken before patient names were scrubbed; keeping it would keep the names.
            if (log.some((file: string) => file.includes(SCRUB_NAMES_MIGRATION))) await removeKeptBackup(backupMarkerPath);
            await fs.promises.rm(backupMarkerPath, { force: true });
        }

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
