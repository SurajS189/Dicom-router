/**
 * @file  [migrate.ts]
 * @description Helps in the creation/update/rollback of tables
 * @author Quest-Global
 */

import fs from 'fs/promises';
import path from 'path';
import { getDb, dbPath } from './connection';

function resolveFromProjectRoot(): string {
    // packaged? (true when running from a `pkg` binary)
    const isPackaged = !!(process as any).pkg;
    // app root folder (real filesystem path)
    const baseDir = isPackaged
        ? path.resolve(__dirname, '..')      // when packaged with `pkg`
        : path.resolve(__dirname, '../../..'); // adjust as needed for dev
    return path.join(baseDir, 'migrations');
}

export async function migrate(): Promise<void> {
    const db = await getDb();
    const migrationsDir = resolveFromProjectRoot();

    // Read directory asynchronously; handle missing dir gracefully
    let entries: string[] = [];
    try {
        const dirents = await fs.readdir(migrationsDir, { withFileTypes: true });
        entries = dirents
            .filter(d => d.isFile() && d.name.endsWith('.sql'))
            .map(d => d.name)
            .sort();
    } catch (err: any) {
        if (err?.code === 'ENOENT') {
            console.log(`No migrations directory found at: ${migrationsDir}. Skipping.`);
            return;
        }
        throw err;
    }

    if (entries.length === 0) {
        console.log('No migration files to apply. Skipping.');
        return;
    }

    await db.exec('BEGIN;');
    try {
        for (const file of entries) {
            const filePath = path.join(migrationsDir, file);
            const sql = await fs.readFile(filePath, 'utf8');
            await db.exec(sql);
        }
        await db.exec('COMMIT;');
        console.log('✓ Migrations applied →', dbPath);
    } catch (e: any) {
        await db.exec('ROLLBACK;');
        console.error('Migration failed:', e?.message || e);
        process.exit(1);
    }
}
