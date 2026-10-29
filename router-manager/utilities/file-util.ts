/**
 * @file  file-util.ts
 * @description Local filesystem helpers.
 */

import fs from 'fs/promises';
import path from 'path';

/**
 * Write bytes so a reader never sees a partial file: write + fsync a temp file in the
 * same directory, then rename it over the destination (atomic on the same volume).
 */
export async function atomicWrite(dest: string, bytes: Buffer): Promise<void> {
    await fs.mkdir(path.dirname(dest), { recursive: true });
    const temp = `${dest}.${process.pid}.tmp`;
    const fh = await fs.open(temp, 'w');
    try {
        await fh.writeFile(bytes);
        await fh.sync();
    } finally {
        await fh.close();
    }
    await fs.rename(temp, dest);
}

/** atomicWrite, unless `dest` already exists. Returns false when it skipped. */
export async function atomicWriteIfAbsent(dest: string, bytes: Buffer): Promise<boolean> {
    try {
        await fs.access(dest);
        return false;
    } catch {
        await atomicWrite(dest, bytes);
        return true;
    }
}
