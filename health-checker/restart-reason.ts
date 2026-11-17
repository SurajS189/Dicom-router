/**
 * @file restart-reason.ts
 * @description Records why the health checker restarted the router, so the router's
 *              heartbeat can report it after the restart. The two run as separate
 *              processes, so the file is the only shared channel.
 */
import fs from 'fs';
import path from 'path';

export interface LastStop {
    reason: string;
    at: string;
}

/** The file both processes agree on. The caller passes the config directory name. */
export function defaultLastStopFile(configDir: string, homeDir: string): string {
    return path.join(homeDir, configDir, 'last-stop.json');
}

export function restartReasonFor(retries: number): string {
    return `health check failed ${retries} times, restarted`;
}

export function recordLastStop(file: string, reason: string, now = new Date()): void {
    const entry: LastStop = { reason, at: now.toISOString() };
    fs.writeFileSync(file, JSON.stringify(entry));
}

/**
 * Reads the recorded restart and deletes the file, so each restart is reported once.
 * A corrupt or empty file yields null and is still deleted, so it cannot break every later boot.
 */
export function takeLastStop(file: string): LastStop | null {
    if (!fs.existsSync(file)) {
        return null;
    }
    try {
        return JSON.parse(fs.readFileSync(file, 'utf8')) as LastStop;
    } catch {
        return null;
    } finally {
        fs.rmSync(file, { force: true });
    }
}
