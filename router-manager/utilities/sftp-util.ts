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

/**
 * Upload `bytes` to `<REMOTE_DIR>/<fileName>` atomically.
 *
 * Writes to `<fileName>.tmp` first and then issues a REMOTE RENAME. Rename is atomic on
 * the target filesystem, so the RIS can never observe a half-transferred PDF — the same
 * guarantee `atomicWrite` gives locally. Streaming straight to the final name would let
 * the RIS pick up a truncated report.
 *
 * The connection is always closed, including on failure — a leaked handle would exhaust
 * the server's session limit after a few retries.
 */
export async function sftpUpload(dest: RadioSftpDestination, fileName: string, bytes: Buffer): Promise<string> {
    const sftp = new SftpClient();
    const remotePath = remoteJoin(dest.REMOTE_DIR, fileName);
    const tempPath = `${remotePath}.tmp`;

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

    try {
        await sftp.connect(connectOptions);

        // The month folder may not exist yet (Radio rotates Aug2026 -> Sep2026).
        if (!(await sftp.exists(dest.REMOTE_DIR))) {
            loggerService.info(`SFTP: remote dir missing, creating ${dest.REMOTE_DIR}`);
            await sftp.mkdir(dest.REMOTE_DIR, true);
        }

        await sftp.put(bytes, tempPath);

        // Windows/OpenSSH rename fails if the target already exists — drop a previous
        // delivery first so re-sends (report revisions) overwrite cleanly.
        if (await sftp.exists(remotePath)) {
            loggerService.info(`SFTP: ${remotePath} exists — removing before rename (re-delivery)`);
            await sftp.delete(remotePath);
        }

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
