// Persist local edits independently of cloud availability. The managed router owns retries.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import CONSTANT from '../../router-manager/utilities/constant';
import { readServiceConfig } from './config-reader';

type Modality = [string, string, number];
type Entries = Record<string, Modality>;
type Change = { name: string; before?: Modality; after?: Modality };
type Job = { id: string; api: string; attempts: number; nextAttempt: number; changes: Change[]; lastError?: string };
type Config = Record<string, unknown>;

const retryInterval = 30 * 60 * 1000;
const attemptLimit = 3;
const queueName = 'modality-sync';

function connection(config: Config) {
    return {
        api: String(config.SERVER_API_URL || CONSTANT.SERVER_API_URL).replace(/\/$/, ''),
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
    const { api } = connection(config);
    const username = String(config.SERVER_API_USERNAME ?? '');
    const url = new URL(api);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
        throw new Error('The configured SPARK API URL is invalid for modality sync.');
    }
    if (api !== job.api) throw new Error('The SPARK API environment changed after this modality change was queued.');
    if (!username || !config.SERVER_API_PASSWORD) throw new Error('SPARK API credentials are missing for modality sync.');
    const post = (route: string, body: unknown, token?: string) => fetch(`${api}${route}`, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20_000),
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(body),
    });
    const auth = await post('/auth/token', { username, password: config.SERVER_API_PASSWORD });
    if (!auth.ok) throw new Error(`Router authentication failed (HTTP ${auth.status}).`);
    const { accessToken } = await auth.json();
    if (typeof accessToken !== 'string' || !accessToken) throw new Error('Missing router access token.');
    const response = await post('/study/router-modalities/sync', { changes: job.changes }, accessToken);
    if (!response.ok) throw new Error(`SPARK modality sync endpoint returned HTTP ${response.status}.`);
    if ((await response.json().catch(() => null))?.status !== 'synced') throw new Error('SPARK did not confirm the modality sync.');
}

function safeFailureReason(error: unknown): string {
    const failure = error as Error & { code?: string; cause?: { code?: string } };
    const code = failure?.cause?.code ?? failure?.code;
    if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'DNS lookup failed for the configured SPARK API host.';
    if (code === 'ETIMEDOUT' || code === 'UND_ERR_CONNECT_TIMEOUT' || failure?.name === 'AbortError') return 'The SPARK API request timed out.';
    if (code === 'ECONNREFUSED' || code === 'ECONNRESET') return 'The connection to the SPARK API was refused or reset.';
    if (/^(The SPARK API environment changed after this modality change was queued\.|The configured SPARK API URL is invalid for modality sync\.|SPARK API credentials are missing for modality sync\.)$/.test(failure?.message ?? '')) return failure.message;
    if (/^(Router authentication failed|Missing router access token|SPARK modality sync endpoint returned HTTP \d+|SPARK did not confirm the modality sync\.)/.test(failure?.message ?? '')) return failure.message;
    return 'The SPARK API could not synchronize the modality change.';
}

export async function processModalitySync(
    configPath: string,
    statusDirectory: string,
    now = Date.now(),
    // eslint-disable-next-line no-unused-vars -- The base rule treats function type parameters as unused values.
    onAttemptFailure: (_attempt: number, _limit: number, _reason: string) => void = () => undefined,
) {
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
            const config = readServiceConfig(configPath);
            await send(job, config);
            await fs.unlink(jobPath);
            return;
        } catch (error) {
            job.lastError = safeFailureReason(error);
            onAttemptFailure(job.attempts, attemptLimit, job.lastError);
            await writeJSON(jobPath, job);
            if (job.attempts < attemptLimit) return;
        }
    }
    // The tray reads only the opaque failure ID. Keep the failed job on disk for recovery.
    await writeJSON(path.join(statusDirectory, 'modality-sync-failed.json'), { id: job.id, reason: job.lastError ?? 'The SPARK API could not synchronize the modality change.' });
    await fs.rename(jobPath, path.join(directory, `${job.id}.failed`));
}

export function startModalitySync(
    configPath: string,
    statusDirectory: string,
    onError: () => void,
    // eslint-disable-next-line no-unused-vars -- The base rule treats function type parameters as unused values.
    onAttemptFailure: (_attempt: number, _limit: number, _reason: string) => void = () => undefined,
) {
    let running = false;
    const tick = async() => {
        if (running) return;
        running = true;
        try {
            await processModalitySync(configPath, statusDirectory, Date.now(), onAttemptFailure);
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
