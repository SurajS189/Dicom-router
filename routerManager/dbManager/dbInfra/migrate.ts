/**
 * @file  [migrate.ts]
 * @description Helps in the creation/update/rollback of tables
 * @author Quest-Global
 */

import fs from 'fs/promises';
import path from 'path';
import { getDb, dbPath } from './connection';
import { CONSTANT, loggerService } from '../../utilities';
import { inspect } from 'util';

const TRANSACTION = CONSTANT.LOCAL_DB.SQL_TRANSACTION;

function resolveFromProjectRoot(): string {
    // packaged? (true when running from a `pkg` binary)
    const isPackaged = !!(process as any).pkg;
    const baseDir = isPackaged
        ? path.resolve(__dirname, '..')      // when packaged with `pkg`
        : path.resolve(__dirname, '../../..');
    return path.join(baseDir, CONSTANT.LOCAL_DB.MIGRATION_DIR_NAME);
}

export async function migrate(): Promise<void> {
    const db = await getDb();
    const migrationsDir = resolveFromProjectRoot();

    // Read directory asynchronously; handle missing dir gracefully
    let entries: string[] = [];
    try {
        const dirEntries = await fs.readdir(migrationsDir, { withFileTypes: true });
        entries = dirEntries
            .filter(d => d.isFile() && d.name.endsWith('.sql'))
            .map(d => d.name)
            .sort();
    } catch (err: any) {
        if (err?.code === CONSTANT.ENOENT) {
            loggerService.info(`No migrations directory found at: ${migrationsDir}. Skipping.`);
            return;
        }
        throw err;
    }

    if (entries.length === 0) {
        loggerService.info('No migration files to apply. Skipping.');
        return;
    }

    await db.exec(TRANSACTION.BEGIN);
    try {
        for (const file of entries) {
            const filePath = path.join(migrationsDir, file);
            const sql = await fs.readFile(filePath, 'utf8');
            try {
                await db.exec(sql);
                loggerService.info(`Applied migration: ${file}`);
            } catch (fileError) {
                loggerService.error(`Failed migration: ${file}: ${inspect(fileError)}`);
                throw fileError;
            }
        }
        await db.exec(TRANSACTION.COMMIT);
        loggerService.info(`Migrations applied: ${dbPath}`);
    } catch (e: any) {
        await db.exec(TRANSACTION.ROLLBACK);
        loggerService.error(`Migration failed: ${inspect(e)}`);
        process.exit(1);
    }
}
