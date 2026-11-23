import { createHash } from 'node:crypto';
import { isIP } from 'node:net';
import CONSTANT from '../../router-manager/utilities/constant';

export class OperatorError extends Error {}

type Modality = [string, string, number];
type Config = Record<string, unknown>;

export function readConfig(contents: string): Config {
    const config: unknown = JSON.parse(contents);
    if (!config || typeof config !== 'object' || Array.isArray(config)) throw new OperatorError('Router configuration must be a JSON object.');
    return config as Config;
}

function modalities(config: Config): Record<string, Modality> {
    const value = config.DICOM_MODALITIES ?? {};
    if (typeof value !== 'object' || Array.isArray(value)) throw new OperatorError('DICOM_MODALITIES must contain named modality entries.');
    return value as Record<string, Modality>;
}

export function modalitySnapshot(config: Config) {
    const entries = modalities(config);
    return { revision: createHash('sha256').update(JSON.stringify(entries)).digest('hex'), entries };
}

export function editModalities(config: Config, request: string): string {
    const payload = readConfig(Buffer.from(request, 'base64').toString('utf8'));
    if (payload.revision !== modalitySnapshot(config).revision) {
        throw new OperatorError('The modality list changed. Reopen the editor before saving.');
    }
    const entries = modalities(payload);
    if (!payload.DICOM_MODALITIES || Object.keys(entries).length > 1000) throw new OperatorError('Invalid modality list.');
    const names = new Set<string>();
    for (const [id, value] of Object.entries(entries)) {
        if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/.test(id) || ['constructor', 'prototype'].includes(id.toLowerCase()) || names.has(id.toLowerCase())) {
            throw new OperatorError('Use unique modality names with letters, numbers, dots, hyphens or underscores.');
        }
        names.add(id.toLowerCase());
        if (!Array.isArray(value) || value.length !== 3) throw new OperatorError(`Enter an AE title, IP address and port for ${id}.`);
        const [ae, host, port] = value;
        if (typeof ae !== 'string' || !/^[\x20-\x7e]{1,16}$/.test(ae) || !ae.trim() || ae.includes('\\')) {
            throw new OperatorError(`Enter an AE title of 1–16 printable characters for ${id}.`);
        }
        // Preserve hostnames used in existing sites and accept literal IPv4 and IPv6 addresses.
        if (typeof host !== 'string' || (!isIP(host) && !/^(?=.{1,253}$)[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/i.test(host))) {
            throw new OperatorError(`Enter a valid IP address or hostname for ${id}.`);
        }
        if (!Number.isInteger(port) || port < 1 || port > 65535) throw new OperatorError(`Enter a port from 1 to 65535 for ${id}.`);
    }
    return `${JSON.stringify({ ...config, DICOM_MODALITIES: entries }, null, 4)}\n`;
}

async function request(url: URL, options: RequestInit = {}) {
    return fetch(url, { ...options, redirect: 'error', signal: options.signal ? AbortSignal.any([options.signal, AbortSignal.timeout(8000)]) : AbortSignal.timeout(8000) });
}

type ConnectivityResult = { connected: boolean | null; detail: string };

async function checkSparkAPI(config: Config): Promise<ConnectivityResult> {
    try {
        const base = new URL(String(config.SERVER_API_URL || CONSTANT.SERVER_API_URL));
        if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash) {
            return { connected: false, detail: 'Spark API requires a valid HTTPS URL' };
        }
        if (!config.SERVER_API_USERNAME || !config.SERVER_API_PASSWORD) {
            return { connected: false, detail: 'Router API credentials are missing' };
        }
        const response = await request(new URL(`${base.href.replace(/\/$/, '')}/auth/token`), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: config.SERVER_API_USERNAME, password: config.SERVER_API_PASSWORD }),
        });
        if (!response.ok) {
            await response.body?.cancel();
            return { connected: false, detail: `authentication failed (HTTP ${response.status})` };
        }
        const body = await response.json().catch(() => null);
        const connected = typeof body?.accessToken === 'string' && Boolean(body.accessToken.trim());
        return { connected, detail: connected ? 'authenticated' : 'authentication failed (no valid token returned)' };
    } catch {
        return { connected: false, detail: 'connection failed or timed out' };
    }
}

export async function cloudStatus(config: Config): Promise<string> {
    const result = await checkSparkAPI(config);
    return `Spark API: ${result.detail}\nChecked: ${new Date().toISOString()}`;
}

function orthancURL(config: Config, suffix: string): URL {
    const base = new URL(String(config.ORTHANC_STATUS_URL ?? CONSTANT.ORTHANC.STATUS_URL));
    if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password || base.search || base.hash) throw new OperatorError('The Orthanc URL is invalid.');
    return new URL(base.href.replace(/\/$/, '') + suffix);
}

async function orthancUnavailable(config: Config, signal?: AbortSignal): Promise<string | undefined> {
    try {
        const response = await request(orthancURL(config, '/system'), { signal });
        await response.body?.cancel();
        return response.ok ? undefined : `Orthanc unavailable (HTTP ${response.status})`;
    } catch {
        return 'Orthanc connection failed or timed out';
    }
}

async function echoModality(config: Config, id: string, signal?: AbortSignal): Promise<ConnectivityResult> {
    try {
        const response = await request(orthancURL(config, `/modalities/${encodeURIComponent(id)}/echo`), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ Timeout: 5 }),
            signal,
        });
        await response.body?.cancel();
        return { connected: response.ok, detail: response.ok ? 'DICOM echo succeeded' : `DICOM echo failed (HTTP ${response.status})` };
    } catch {
        return signal?.aborted
            ? { connected: null, detail: 'Not completed before check deadline' }
            : { connected: false, detail: 'Modality connection failed or timed out' };
    }
}

export async function checkModality(config: Config, id: string): Promise<string> {
    if (!Object.prototype.hasOwnProperty.call(modalities(config), id)) throw new OperatorError('The selected modality is not in the saved configuration.');
    const unavailable = await orthancUnavailable(config);
    const detail = unavailable ?? (await echoModality(config, id)).detail;
    return `${id}: ${detail}\nChecked: ${new Date().toISOString()}`;
}

export async function connectivityStatus(config: Config) {
    const ids = Object.keys(modalities(config)).sort((a, b) => a.localeCompare(b));
    const deadline = AbortSignal.timeout(35_000);
    const [cloud, unavailable] = await Promise.all([
        checkSparkAPI(config),
        ids.length ? orthancUnavailable(config, deadline) : Promise.resolve(undefined),
    ]);
    const devices = ids.map(name => ({
        name,
        connected: null as boolean | null,
        detail: 'Not completed before check deadline',
    }));
    if (unavailable) {
        for (const device of devices) device.detail = unavailable;
    } else {
        // Bound simultaneous DICOM associations and keep the helper responsive on large sites.
        let next = 0;
        const worker = async() => {
            while (next < ids.length && !deadline.aborted) {
                const index = next++;
                Object.assign(devices[index], await echoModality(config, ids[index], deadline));
            }
        };
        await Promise.all(Array.from({ length: Math.min(ids.length, 8) }, worker));
    }
    return { checkedAt: new Date().toISOString(), cloud, modalities: devices };
}

export async function verifyModalities(config: Config): Promise<string> {
    const response = await request(orthancURL(config, '/modalities?expand'));
    if (!response.ok) return '';
    const active = (await response.json()) as Record<string, { AET: string; Host: string; Port: number }>;
    const expected = Object.entries(modalities(config));
    return Object.keys(active).length === expected.length && expected.every(([id, [ae, host, port]]) => active[id]?.AET === ae && active[id]?.Host === host && active[id]?.Port === port) ? 'ok' : '';
}
