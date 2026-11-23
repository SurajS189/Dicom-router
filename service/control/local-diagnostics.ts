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
    return fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(8000) });
}

export async function cloudStatus(config: Config): Promise<string> {
    const base = new URL(String(config.SERVER_API_URL || CONSTANT.SERVER_API_URL));
    if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash) throw new OperatorError('Cloud diagnostics require an HTTPS Spark API URL.');
    if (!config.SERVER_API_USERNAME || !config.SERVER_API_PASSWORD) throw new OperatorError('Spark API credentials are missing from the router configuration.');
    let api: string;
    try {
        const response = await request(new URL(`${base.href.replace(/\/$/, '')}/auth/token`), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: config.SERVER_API_USERNAME, password: config.SERVER_API_PASSWORD }),
        });
        api = response.ok && typeof (await response.json()).accessToken === 'string' ? 'authenticated' : `authentication failed (HTTP ${response.status})`;
    } catch {
        api = 'connection failed or timed out';
    }
    let storage = 'probe not configured';
    if (config.S3_CONNECTIVITY_PROBE_URL) {
        try {
            const url = new URL(String(config.S3_CONNECTIVITY_PROBE_URL));
            if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Invalid probe URL');
            const response = await request(url, { headers: { Range: 'bytes=0-0' } });
            await response.body?.cancel();
            storage = response.ok ? 'read succeeded' : `read failed (HTTP ${response.status})`;
        } catch {
            storage = 'connection failed or timed out';
        }
    }
    return `Spark API: ${api}\nS3 test object: ${storage}\nChecked: ${new Date().toISOString()}`;
}

function orthancURL(config: Config, suffix: string): URL {
    const base = new URL(String(config.ORTHANC_STATUS_URL ?? CONSTANT.ORTHANC.STATUS_URL));
    if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password || base.search || base.hash) throw new OperatorError('The Orthanc URL is invalid.');
    return new URL(base.href.replace(/\/$/, '') + suffix);
}

export async function checkModality(config: Config, id: string): Promise<string> {
    if (!Object.prototype.hasOwnProperty.call(modalities(config), id)) throw new OperatorError('The selected modality is not in the saved configuration.');
    const root = orthancURL(config, '/system');
    try {
        const system = await request(root);
        if (!system.ok) return `${id}: Orthanc unavailable (HTTP ${system.status})`;
        await system.body?.cancel();
        const result = await request(orthancURL(config, `/modalities/${encodeURIComponent(id)}/echo`), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ Timeout: 5 }),
        });
        await result.body?.cancel();
        return `${id}: ${result.ok ? 'DICOM echo succeeded' : `DICOM echo failed (HTTP ${result.status})`}\nChecked: ${new Date().toISOString()}`;
    } catch {
        return `${id}: Orthanc or modality connection failed or timed out\nChecked: ${new Date().toISOString()}`;
    }
}

export async function verifyModalities(config: Config): Promise<string> {
    const response = await request(orthancURL(config, '/modalities?expand'));
    if (!response.ok) return '';
    const active = (await response.json()) as Record<string, { AET: string; Host: string; Port: number }>;
    const expected = Object.entries(modalities(config));
    return Object.keys(active).length === expected.length && expected.every(([id, [ae, host, port]]) => active[id]?.AET === ae && active[id]?.Host === host && active[id]?.Port === port) ? 'ok' : '';
}
