/**
 * @file  sftp-util.ts
 * @description Uploads a file to the RIS device over SFTP, atomically.
 */

import fs from 'fs/promises';
import SftpClient from 'ssh2-sftp-client';
import { RadioSftpDestination } from '../models-manager/configuration-service.model';
import loggerService from './logger';

/** Remote paths are always POSIX-style, even when the server is Windows. */
function remoteJoin(dir: string, name: string): string {
    return `${dir.replace(/[\\/]+$/, '').replace(/\\/g, '/')}/${name}`;
}

/** Same credentials and host for every delivery to this destination. */
async function connectOptionsFor(dest: RadioSftpDestination): Promise<Record<string, unknown>> {
    const connectOptions: Record<string, unknown> = {
        host: dest.HOST,
        port: dest.PORT ?? 22,
        username: dest.USERNAME,
        readyTimeout: 20000,
    };
    if (dest.PRIVATE_KEY_PATH) {
        connectOptions.privateKey = await fs.readFile(dest.PRIVATE_KEY_PATH);
        if (dest.PASSPHRASE) connectOptions.passphrase = dest.PASSPHRASE;
    } else {
        connectOptions.password = dest.PASSWORD;
    }
    return connectOptions;
}

/**
 * Upload `bytes` to `<REMOTE_DIR>/<fileName>` atomically. Returns null, uploading
 * nothing, when that file already exists.
 *
 * Writes to `<fileName>.tmp` first and then issues a REMOTE RENAME. Rename is atomic on
 * the target filesystem, so the RIS can never observe a half-transferred PDF — the same
 * Streaming straight to the final name would let the RIS pick up a truncated report.
 *
 * The connection is always closed, including on failure — a leaked handle would exhaust
 * the server's session limit after a few retries.
 */
export async function sftpUpload(dest: RadioSftpDestination, fileName: string, bytes: Buffer): Promise<string | null> {
    const sftp = new SftpClient();
    const remotePath = remoteJoin(dest.REMOTE_DIR, fileName);
    const tempPath = `${remotePath}.tmp`;

    try {
        await sftp.connect(await connectOptionsFor(dest));

        // The month folder may not exist yet (Radio rotates Aug2026 -> Sep2026).
        if (!(await sftp.exists(dest.REMOTE_DIR))) {
            loggerService.info(`SFTP: remote dir missing, creating ${dest.REMOTE_DIR}`);
            await sftp.mkdir(dest.REMOTE_DIR, true);
        }

        // Never replace an existing report: it may be one the doctor made in Radio itself.
        if (await sftp.exists(remotePath)) {
            loggerService.warn(`SFTP: ${remotePath} already exists — not overwriting`);
            return null;
        }

        await sftp.put(bytes, tempPath);
        await sftp.rename(tempPath, remotePath);
        return remotePath;
    } finally {
        try {
            await sftp.end();
        } catch (e) {
            loggerService.warn(`SFTP: error closing connection to ${dest.HOST}: ${(e as Error).message}`);
        }
    }
}

/**
 * Like sftpUpload, but replaces a file that is already there. Writes `<name>.part` first, so
 * Radio never sees a half-written PDF, and removes the `.part` file if anything fails.
 */
export async function sftpReplace(dest: RadioSftpDestination, remoteDir: string, fileName: string, bytes: Buffer): Promise<string> {
    const sftp = new SftpClient();
    const remotePath = remoteJoin(remoteDir, fileName);
    const partPath = `${remotePath}.part`;
    try {
        await sftp.connect(await connectOptionsFor(dest));
        if (!(await sftp.exists(remoteDir))) {
            await sftp.mkdir(remoteDir, true);
        }
        await sftp.put(bytes, partPath);
        if (await sftp.exists(remotePath)) {
            await sftp.delete(remotePath);
        }
        await sftp.rename(partPath, remotePath);
        return remotePath;
    } catch (err) {
        await sftp.delete(partPath).catch(() => undefined);
        throw err;
    } finally {
        await sftp.end().catch(() => undefined);
    }
}
