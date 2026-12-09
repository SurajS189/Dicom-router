import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createSocket } from 'node:dgram';
import { isIP } from 'node:net';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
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
        // Match the SPARK router-modality endpoint's 100-character host limit.
        if (typeof host !== 'string' || host.length > 100 || (!isIP(host) && !/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/i.test(host))) {
            throw new OperatorError(`Enter a valid IP address or hostname of at most 100 characters for ${id}.`);
        }
        if (!Number.isInteger(port) || port < 1 || port > 65535) throw new OperatorError(`Enter a port from 1 to 65535 for ${id}.`);
    }
    return `${JSON.stringify({ ...config, DICOM_MODALITIES: entries }, null, 4)}\n`;
}

async function request(url: URL, options: RequestInit = {}) {
    return fetch(url, { ...options, redirect: 'error', signal: options.signal ? AbortSignal.any([options.signal, AbortSignal.timeout(8000)]) : AbortSignal.timeout(8000) });
}

type ConnectivityResult = { connected: boolean | null; detail: string };

type RouterIdentity = { routerName?: string; siteName?: string; orgName?: string };
export type RouterEndpointInfo = { ipAddresses: string[]; aeTitle: string; port: number };
type ConnectivitySnapshot = {
    checkedAt: string;
    cloud: ConnectivityResult;
    modalities: Array<{ name: string; ping: ConnectivityResult } & ConnectivityResult>;
    identity: RouterIdentity;
    endpoint: RouterEndpointInfo;
    configuredRIS: string[];
};

/** Return local IPv4 addresses with the default-route address first when it can be discovered. */
async function routerIPv4Addresses(): Promise<string[]> {
    const addresses = Object.values(networkInterfaces()).flatMap(entries => entries ?? [])
        .filter(entry => entry.family === 'IPv4' && !entry.internal && !entry.address.startsWith('169.254.'))
        .map(entry => entry.address);
    const unique = [...new Set(addresses)];
    if (unique.length < 2) return unique;

    // A UDP connect selects the OS route and local interface without sending a packet.
    // This avoids platform-specific route parsing while keeping this display-only lookup offline-safe.
    const primary = await new Promise<string | undefined>(resolve => {
        const socket = createSocket('udp4');
        let settled = false;
        const finish = (address?: string) => {
            if (settled) return;
            settled = true;
            clearTimeout(timeout);
            try { socket.close(); } catch { /* The socket can already be closed after a route lookup error. */ }
            resolve(address);
        };
        const timeout = setTimeout(() => finish(), 1000);
        socket.once('error', () => finish());
        try {
            socket.connect(53, '1.1.1.1', () => finish(socket.address().address));
        } catch {
            finish();
        }
    });
    return primary && unique.includes(primary) ? [primary, ...unique.filter(address => address !== primary)] : unique;
}

export async function routerEndpointInfo(config: Config): Promise<RouterEndpointInfo> {
    const dicomPort = Number(config.DICOM_PORT ?? CONSTANT.ORTHANC.DICOM_PORT);
    return {
        ipAddresses: await routerIPv4Addresses(),
        aeTitle: label(config.DICOM_AETITLE) ?? CONSTANT.ORTHANC.DICOM_AETITLE,
        port: Number.isInteger(dicomPort) && dicomPort > 0 && dicomPort <= 65535 ? dicomPort : CONSTANT.ORTHANC.DICOM_PORT,
    };
}

function label(value: unknown): string | undefined {
    return typeof value === 'string' ? value.trim().slice(0, 160) || undefined : undefined;
}

function configuredRIS(config: Config): string[] {
    const service = config.CONFIGURATION_SERVICE as { SOURCES?: unknown; DESTINATIONS?: unknown } | undefined;
    const entries = [service?.SOURCES, service?.DESTINATIONS].flatMap(value => Array.isArray(value) ? value : []);
    const integrations = new Set<string>();
    for (const entry of entries) {
        const vendor = entry?.TYPE === 'VENDOR_API' ? entry.VENDOR : entry?.TYPE;
        if (vendor === 'RADIO') integrations.add('Radio');
        if (vendor === 'LABMAT') integrations.add('Labmate');
        if (vendor === 'ITDOSE') integrations.add('IT Dose');
    }
    if (config.LABMAT_API_KEY || config.LABMAT_API_KEY_HASH) integrations.add('Labmate');
    return [...integrations].sort();
}

async function cloudIdentity(base: URL, token: string): Promise<RouterIdentity | undefined> {
    try {
        const response = await request(new URL(`${base.href.replace(/\/$/, '')}/study/router-identity`), {
            headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) {
            await response.body?.cancel();
            return undefined;
        }
        const body = await response.json();
        return { routerName: label(body?.routerName), siteName: label(body?.siteName), orgName: label(body?.orgName) };
    } catch {
        // Older backends may return an empty success response. Keep the API auth result independent.
        return undefined;
    }
}

async function checkSparkAPI(config: Config, includeIdentity = false): Promise<ConnectivityResult & { identity?: RouterIdentity }> {
    try {
        const base = new URL(String(config.SERVER_API_URL || CONSTANT.SERVER_API_URL));
        if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash) {
            return { connected: false, detail: 'SPARK API requires a valid HTTPS URL' };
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
        if (!connected) return { connected, detail: 'authentication failed (no valid token returned)' };
        const identity = includeIdentity ? await cloudIdentity(base, body.accessToken) : undefined;
        return { connected, detail: 'authenticated', identity };
    } catch {
        return { connected: false, detail: 'connection failed or timed out' };
    }
}

export async function cloudStatus(config: Config): Promise<string> {
    const result = await checkSparkAPI(config);
    return `SPARK API: ${result.detail}\nChecked: ${new Date().toISOString()}`;
}

function orthancURL(config: Config, suffix: string): URL {
    const base = new URL(String(config.ORTHANC_STATUS_URL ?? CONSTANT.ORTHANC.STATUS_URL));
    if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password || base.search || base.hash) throw new OperatorError('The Orthanc URL is invalid.');
    return new URL(base.href.replace(/\/$/, '') + suffix);
}

function orthancAuthorization(config: Config): string {
    const username = config.ORTHANC_API_USERNAME;
    const password = config.ORTHANC_API_PASSWORD;
    if (typeof username !== 'string' || !username || typeof password !== 'string' || !password) {
        throw new OperatorError('Orthanc REST API credentials are missing from the router configuration.');
    }
    return `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;
}

/** Keep Orthanc's protected REST credentials on loopback requests only. */
function requestOrthanc(config: Config, url: URL, options: RequestInit = {}) {
    if (!['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname)) {
        throw new OperatorError('The Orthanc URL must point to this computer.');
    }
    const headers = new Headers(options.headers);
    headers.set('Authorization', orthancAuthorization(config));
    return request(url, { ...options, headers });
}

async function orthancUnavailable(config: Config, signal?: AbortSignal): Promise<string | undefined> {
    try {
        const response = await requestOrthanc(config, orthancURL(config, '/system'), { signal });
        await response.body?.cancel();
        return response.ok ? undefined : `Orthanc unavailable (HTTP ${response.status})`;
    } catch (error) {
        if (error instanceof OperatorError) return error.message;
        return 'Orthanc connection failed or timed out';
    }
}

async function echoModality(config: Config, id: string, signal?: AbortSignal): Promise<ConnectivityResult> {
    try {
        const response = await requestOrthanc(config, orthancURL(config, `/modalities/${encodeURIComponent(id)}/echo`), {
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

const executePing = promisify(execFile);
const notChecked: ConnectivityResult = { connected: null, detail: 'Not completed before check deadline' };

async function pingModality(host: unknown, signal?: AbortSignal): Promise<ConnectivityResult> {
    if (typeof host !== 'string' || (!isIP(host) && !/^(?=.{1,253}$)[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/i.test(host))) {
        return { connected: null, detail: 'Modality host is invalid' };
    }
    try {
        const options = { signal, timeout: 4000, windowsHide: true };
        if (process.platform === 'win32') {
            // Use the ICMP status directly. Windows ping.exe can count a gateway error as a reply.
            const powershell = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
            const command = `$ping = New-Object System.Net.NetworkInformation.Ping; try { if ($ping.Send('${host}', 2000).Status -ne 'Success') { exit 1 } } catch { exit 1 } finally { $ping.Dispose() }`;
            await executePing(powershell, ['-NoProfile', '-NonInteractive', '-Command', command], options);
        } else {
            const binary = isIP(host) === 6 && process.platform === 'darwin' ? '/sbin/ping6' : process.platform === 'darwin' ? '/sbin/ping' : 'ping';
            await executePing(binary, ['-c', '1', host], options);
        }
        return { connected: true, detail: 'ICMP ping replied' };
    } catch (error) {
        if (signal?.aborted) return notChecked;
        const { code } = error as { code?: string };
        if (code === 'ENOENT' || code === 'EACCES') return { connected: null, detail: 'ICMP ping tool unavailable' };
        return { connected: false, detail: 'No ICMP ping reply' };
    }
}

async function checkDevice(config: Config, name: string, orthanc: Promise<string | undefined>, ping: typeof pingModality, signal?: AbortSignal) {
    const [pingResult, echo] = await Promise.all([
        ping(modalities(config)[name]?.[1], signal),
        orthanc.then(unavailable => unavailable ? { connected: null, detail: unavailable } : echoModality(config, name, signal)),
    ]);
    return { name, ...echo, ping: pingResult };
}

export async function modalityEchoResult(config: Config, id: string): Promise<ConnectivityResult> {
    if (!Object.prototype.hasOwnProperty.call(modalities(config), id)) throw new OperatorError('The selected modality is not in the saved configuration.');
    const unavailable = await orthancUnavailable(config);
    return unavailable ? { connected: null, detail: unavailable } : echoModality(config, id);
}

export async function checkModality(config: Config, id: string): Promise<string> {
    const { detail } = await modalityEchoResult(config, id);
    return `${id}: ${detail}\nChecked: ${new Date().toISOString()}`;
}

export async function refreshConnectivity(config: Config, target: string, snapshot: Awaited<ReturnType<typeof connectivityStatus>>, ping = pingModality) {
    const endpoint = await routerEndpointInfo(config);
    if (!target) {
        const { identity, ...cloud } = await checkSparkAPI(config, true);
        const lastKnownIdentity = identity ?? snapshot.identity;
        return { ...snapshot, cloud, endpoint, identity: { ...lastKnownIdentity, routerName: label(config.ROUTER_NAME) ?? lastKnownIdentity.routerName } };
    }
    if (!Object.prototype.hasOwnProperty.call(modalities(config), target)) return undefined;
    const result = await checkDevice(config, target, orthancUnavailable(config), ping);
    return {
        ...snapshot,
        endpoint,
        modalities: snapshot.modalities.map(entry => entry.name === target ? result : entry),
    };
}

export async function connectivityStatus(config: Config, ping = pingModality): Promise<ConnectivitySnapshot> {
    const ids = Object.keys(modalities(config)).sort((a, b) => a.localeCompare(b));
    const deadline = AbortSignal.timeout(35_000);
    const cloudCheck = checkSparkAPI(config, true);
    const orthanc = ids.length ? orthancUnavailable(config, deadline) : Promise.resolve(undefined);
    const devices = ids.map(name => ({ name, ...notChecked, ping: notChecked }));
    // Bound simultaneous device probes. Ping still runs when Orthanc cannot perform Echo.
    let next = 0;
    const worker = async() => {
        while (next < ids.length && !deadline.aborted) {
            const index = next++;
            Object.assign(devices[index], await checkDevice(config, ids[index], orthanc, ping, deadline));
        }
    };
    const [{ identity, ...cloud }] = await Promise.all([
        cloudCheck,
        Promise.all(Array.from({ length: Math.min(ids.length, 8) }, worker)),
    ]);
    const routerName = label(config.ROUTER_NAME) ?? identity?.routerName;
    return {
        checkedAt: new Date().toISOString(),
        cloud,
        modalities: devices,
        identity: { ...identity, routerName },
        endpoint: await routerEndpointInfo(config),
        configuredRIS: configuredRIS(config),
    };
}

export async function verifyModalities(config: Config): Promise<string> {
    const response = await requestOrthanc(config, orthancURL(config, '/modalities?expand'));
    if (!response.ok) {
        await response.body?.cancel();
        throw new OperatorError(`Orthanc modality lookup returned HTTP ${response.status}.`);
    }
    const active = await response.json().catch(() => null) as Record<string, { AET: string; Host: string; Port: number }> | null;
    if (!active || typeof active !== 'object' || Array.isArray(active)) {
        throw new OperatorError('Orthanc returned an invalid modality table.');
    }
    const expected = Object.entries(modalities(config));
    return Object.keys(active).length === expected.length && expected.every(([id, [ae, host, port]]) => active[id]?.AET === ae && active[id]?.Host === host && active[id]?.Port === port) ? 'ok' : '';
}
