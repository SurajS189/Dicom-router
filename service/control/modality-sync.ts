// Reconcile the loaded config with SPARK independently of cloud availability.
// Persist retries so a router restart cannot lose an outstanding sync.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import CONSTANT from '../../router-manager/utilities/constant';
import { readServiceConfig } from './config-reader';

type Modality = [string, string, number];
type Entries = Record<string, Modality>;
type Change = { name: string; before?: Modality; after?: Modality };
type Job = { id: string; attempts: number; nextAttempt: number; lastError?: string };
type Config = Record<string, unknown>;

const retryInterval = 30 * 60 * 1000;
const warningAttempt = 3;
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

async function enqueue(configPath: string): Promise<void> {
    const directory = path.join(path.dirname(configPath), queueName);
    await fs.mkdir(directory, { recursive: true, mode: 0o700 });
    const id = `${Date.now()}-${randomUUID()}`;
    await writeJSON(path.join(directory, `${id}.json`), { id, attempts: 0, nextAttempt: 0 } satisfies Job);
}

/** Every managed startup checks the backend against the config that actually booted. */
export async function queueModalityReconciliation(configPath: string): Promise<void> {
    const directory = path.join(path.dirname(configPath), queueName);
    await fs.mkdir(directory, { recursive: true, mode: 0o700 });
    const pending = (await fs.readdir(directory)).filter(name => /^\d+-[\da-f-]+\.json$/.test(name)).sort()[0];
    if (!pending) {
        await enqueue(configPath);
    } else {
        // A new config load should not wait for an earlier network backoff.
        const file = path.join(directory, pending);
        const job: Job = JSON.parse(await fs.readFile(file, 'utf8'));
        await writeJSON(file, { ...job, nextAttempt: 0 });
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
    await queueModalityReconciliation(configPath);
}

async function send(config: Config) {
    const { api } = connection(config);
    const username = String(config.SERVER_API_USERNAME ?? '');
    const url = new URL(api);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
        throw new Error('The configured SPARK API URL is invalid for modality sync.');
    }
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
    const listed = await fetch(`${api}/study/router-modalities`, {
        method: 'GET', redirect: 'error', signal: AbortSignal.timeout(20_000),
        headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!listed.ok) throw new Error(`SPARK modality list endpoint returned HTTP ${listed.status}.`);
    const devices = (await listed.json().catch(() => null))?.devices;
    if (!Array.isArray(devices) || devices.some(device => !device || typeof device.name !== 'string' ||
        typeof device.aeTitle !== 'string' || typeof device.host !== 'string' || !Number.isInteger(device.port))) {
        throw new Error('SPARK returned an invalid modality list.');
    }
    if (!Object.prototype.hasOwnProperty.call(config, 'DICOM_MODALITIES')) {
        throw new Error('Router config is missing DICOM_MODALITIES; backend modalities were left unchanged.');
    }
    const desired = config.DICOM_MODALITIES as Entries;
    if (!desired || typeof desired !== 'object' || Array.isArray(desired)) throw new Error('Router config has an invalid modality list.');
    if (!Object.keys(desired).length && devices.length) throw new Error('Router config has no modalities; backend modalities were left unchanged.');
    if (Object.keys(desired).length > 50) throw new Error('Router config exceeds the SPARK limit of 50 modalities.');
    if (Object.values(desired).some(fields => !Array.isArray(fields) || typeof fields[1] !== 'string' || fields[1].length > 100)) {
        throw new Error('Router config contains a modality host that exceeds the SPARK limit of 100 characters.');
    }
    const active = new Map<string, Modality>(devices.map(device => [device.name, [device.aeTitle, device.host, device.port]]));
    const changes: Change[] = [];
    for (const name of new Set([...active.keys(), ...Object.keys(desired)])) {
        const before = active.get(name);
        const after = Object.prototype.hasOwnProperty.call(desired, name) ? desired[name] : undefined;
        const normalize = (entry?: Modality) => entry && [String(entry[0]).trim(), String(entry[1]).trim(), Number(entry[2])];
        if (JSON.stringify(normalize(before)) !== JSON.stringify(normalize(after))) changes.push({ name, before, after });
    }
    if (!changes.length) return;
    const response = await post('/study/router-modalities/sync', { changes }, accessToken);
    if (!response.ok) throw new Error(`SPARK modality sync endpoint returned HTTP ${response.status}.`);
    if ((await response.json().catch(() => null))?.status !== 'synced') throw new Error('SPARK did not confirm the modality sync.');
}

function safeFailureReason(error: unknown): string {
    const failure = error as Error & { code?: string; cause?: { code?: string } };
    const code = failure?.cause?.code ?? failure?.code;
    if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'DNS lookup failed for the configured SPARK API host.';
    if (code === 'ETIMEDOUT' || code === 'UND_ERR_CONNECT_TIMEOUT' || failure?.name === 'AbortError') return 'The SPARK API request timed out.';
    if (code === 'ECONNREFUSED' || code === 'ECONNRESET') return 'The connection to the SPARK API was refused or reset.';
    if (/^(The configured SPARK API URL is invalid for modality sync\.|SPARK API credentials are missing for modality sync\.|SPARK returned an invalid modality list\.|Router config is missing DICOM_MODALITIES; backend modalities were left unchanged\.|Router config has an invalid modality list\.|Router config exceeds the SPARK limit of 50 modalities\.|Router config contains a modality host that exceeds the SPARK limit of 100 characters\.)$/.test(failure?.message ?? '')) return failure.message;
    if (/^(Router authentication failed|Missing router access token|SPARK modality list endpoint returned HTTP \d+|SPARK modality sync endpoint returned HTTP \d+|SPARK did not confirm the modality sync\.)/.test(failure?.message ?? '')) return failure.message;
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
    if (job.nextAttempt > now) return;
    job.attempts++;
    job.nextAttempt = now + retryInterval;
    await writeJSON(jobPath, job);
    try {
        const config = readServiceConfig(configPath);
        await send(config);
        await fs.unlink(jobPath);
        await fs.rm(path.join(statusDirectory, 'modality-sync-failed.json'), { force: true });
    } catch (error) {
        job.lastError = safeFailureReason(error);
        onAttemptFailure(job.attempts, warningAttempt, job.lastError);
        await writeJSON(jobPath, job);
        if (job.attempts >= warningAttempt) {
            await writeJSON(path.join(statusDirectory, 'modality-sync-failed.json'), { id: job.id, reason: job.lastError });
        }
    }
}

export function startModalitySync(
    configPath: string,
    statusDirectory: string,
    onError: () => void,
    // eslint-disable-next-line no-unused-vars -- The base rule treats function type parameters as unused values.
    onAttemptFailure: (_attempt: number, _limit: number, _reason: string) => void = () => undefined,
) {
    let running = false;
    let initialized = false;
    const tick = async() => {
        if (running) return;
        running = true;
        try {
            if (!initialized) {
                await queueModalityReconciliation(configPath);
                initialized = true;
            }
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
