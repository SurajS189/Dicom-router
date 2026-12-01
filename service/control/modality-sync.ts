// Persist local edits independently of cloud availability. The managed router owns retries.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import CONSTANT from '../../router-manager/utilities/constant';

type Modality = [string, string, number];
type Entries = Record<string, Modality>;
type Change = { name: string; before?: Modality; after?: Modality };
type Job = { id: string; api: string; username: string; attempts: number; nextAttempt: number; changes: Change[] };
type Config = Record<string, unknown>;

const retryInterval = 30 * 60 * 1000;
const attemptLimit = 3;
const queueName = 'modality-sync';

function connection(config: Config) {
    return {
        api: String(config.SERVER_API_URL || CONSTANT.SERVER_API_URL).replace(/\/$/, ''),
        username: String(config.SERVER_API_USERNAME ?? ''),
    };
}

async function writeJSON(file: string, value: unknown) {
    const temporary = `${file}.${randomUUID()}.tmp`;
    try {
        await fs.writeFile(temporary, JSON.stringify(value), { flag: 'wx', mode: 0o644 });
        await fs.rename(temporary, file);
    } finally {
        await fs.rm(temporary, { force: true });
    }
}

export async function queueModalitySync(configPath: string, previous: Config, current: Config) {
    const before = (previous.DICOM_MODALITIES ?? {}) as Entries;
    const after = (current.DICOM_MODALITIES ?? {}) as Entries;
    const changes: Change[] = [];
    for (const name of new Set([...Object.keys(before), ...Object.keys(after)])) {
        const original = Object.prototype.hasOwnProperty.call(before, name) ? before[name] : undefined;
        const updated = Object.prototype.hasOwnProperty.call(after, name) ? after[name] : undefined;
        if (JSON.stringify(original) !== JSON.stringify(updated)) changes.push({ name, before: original, after: updated });
    }
    if (!changes.length) return;
    const directory = path.join(path.dirname(configPath), queueName);
    await fs.mkdir(directory, { recursive: true, mode: 0o700 });
    const id = `${Date.now()}-${randomUUID()}`;
    const job: Job = { ...connection(current), id, attempts: 0, nextAttempt: 0, changes };
    await writeJSON(path.join(directory, `${id}.json`), job);
}

async function send(job: Job, config: Config) {
    const { api, username } = connection(config);
    const url = new URL(api);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
        api !== job.api || username !== job.username || !username || !config.SERVER_API_PASSWORD) {
        throw new Error('The router configuration does not match the queued change.');
    }
    const post = (route: string, body: unknown, token?: string) => fetch(`${api}${route}`, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20_000),
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(body),
    });
    const auth = await post('/auth/token', { username, password: config.SERVER_API_PASSWORD });
    if (!auth.ok) throw new Error('Router authentication failed.');
    const { accessToken } = await auth.json();
    if (typeof accessToken !== 'string' || !accessToken) throw new Error('Missing router access token.');
    const response = await post('/study/router-modalities/sync', { changes: job.changes }, accessToken);
    if (!response.ok || (await response.json()).status !== 'synced') throw new Error('Cloud modality sync failed.');
}

export async function processModalitySync(configPath: string, statusDirectory: string, now = Date.now()) {
    const directory = path.join(path.dirname(configPath), queueName);
    const files = await fs.readdir(directory).catch(error => {
        if (error.code === 'ENOENT') return [];
        throw error;
    });
    const file = files.filter(name => /^\d+-[\da-f-]+\.json$/.test(name)).sort()[0];
    if (!file) return;
    const jobPath = path.join(directory, file);
    const job: Job = JSON.parse(await fs.readFile(jobPath, 'utf8'));
    if (job.attempts < attemptLimit && job.nextAttempt > now) return;
    if (job.attempts < attemptLimit) {
        job.attempts++;
        job.nextAttempt = now + retryInterval;
        await writeJSON(jobPath, job);
        try {
            const config = JSON.parse((await fs.readFile(configPath, 'utf8')).replace(/^\uFEFF/, ''));
            await send(job, config);
            await fs.unlink(jobPath);
            return;
        } catch {
            if (job.attempts < attemptLimit) return;
        }
    }
    // The tray reads only the opaque failure ID. Keep the failed job on disk for recovery.
    await writeJSON(path.join(statusDirectory, 'modality-sync-failed.json'), { id: job.id });
    await fs.rename(jobPath, path.join(directory, `${job.id}.failed`));
}

export function startModalitySync(configPath: string, statusDirectory: string, onError: () => void) {
    let running = false;
    const tick = async() => {
        if (running) return;
        running = true;
        try {
            await processModalitySync(configPath, statusDirectory);
        } catch {
            onError();
        } finally {
            running = false;
        }
    };
    const timer = setInterval(() => { void tick(); }, 30_000);
    timer.unref();
    void tick();
}
