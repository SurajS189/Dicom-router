import fs from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';
import CONSTANT from '../../router-manager/utilities/constant';
import { OperatorError } from './local-diagnostics';

const compress = promisify(gzip);
const maxCompressedBytes = 3_000_000;
const maxOriginalBytes = 50_000_000;
const attachmentLimitMessage = 'The selected compressed logs exceed the 3 MB total attachment limit. Select smaller or fewer logs.';
const originalLimitMessage = 'The selected logs exceed the 50 MB safety limit. Select smaller or fewer logs.';

const logName = /^\d{4}-[\dT.Z-]+\.log$/;

export async function listSupportLogs(directory: string) {
    const entries = await fs.readdir(path.join(directory, 'logs'), { withFileTypes: true }).catch(() => []);
    const files = await Promise.all(entries.filter(entry => entry.isFile() && logName.test(entry.name)).map(async(entry) => {
        const stat = await fs.lstat(path.join(directory, 'logs', entry.name)).catch(() => null);
        return stat?.isFile() && stat.size ? { filename: entry.name, modified: stat.mtime.toISOString() } : null;
    }));
    return files.filter(file => file !== null).sort((left, right) => right.modified.localeCompare(left.modified));
}

async function readLog(directory: string, filename: string, remaining: number): Promise<Buffer> {
    if (!logName.test(filename)) throw new OperatorError('Select an existing router log.');
    const source = path.join(directory, 'logs', filename);
    if (!(await fs.lstat(source)).isFile()) throw new OperatorError('Select an existing router log.');
    const file = await fs.open(source, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    try {
        const stat = await file.stat();
        if (!stat.isFile() || !stat.size) throw new OperatorError('Select a nonempty router log.');
        if (stat.size > remaining) throw new OperatorError(originalLimitMessage);
        const content = Buffer.alloc(stat.size);
        // Snapshot original bytes at the observed size, even if the logger continues appending.
        let offset = 0;
        while (offset < content.length) {
            const { bytesRead } = await file.read(content, offset, content.length - offset, offset);
            if (!bytesRead) throw new OperatorError('A log rotated while it was being read. Try again.');
            offset += bytesRead;
        }
        return content;
    } finally {
        await file.close();
    }
}

export async function sendSupportLogs(config: Record<string, unknown>, directory: string, selected?: string | string[]): Promise<string> {
    const available = await listSupportLogs(directory);
    const latest = available.slice(0, 1).map(file => file.filename);
    const names = Array.isArray(selected)
        ? selected.length ? selected : latest
        : selected ? selected.split(',') : latest;
    if (!names.length) throw new OperatorError('No local router logs were found.');
    if (names.length > 10 || new Set(names).size !== names.length || names.some(name => !available.some(file => file.filename === name))) {
        throw new OperatorError('Select up to ten existing router logs.');
    }
    let remaining = maxOriginalBytes;
    let compressedSize = 0;
    const logs = [];
    for (const filename of names) {
        const content = await readLog(directory, filename, remaining);
        remaining -= content.length;
        // Keep the original-byte ceiling for safety; the user-facing attachment limit applies to gzip bytes.
        const zipped = await compress(content);
        compressedSize += zipped.length;
        if (compressedSize > maxCompressedBytes) throw new OperatorError(attachmentLimitMessage);
        logs.push({ filename, gzip: zipped.toString('base64') });
    }
    const base = new URL(String(config.SERVER_API_URL || CONSTANT.SERVER_API_URL));
    if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash) {
        throw new OperatorError('Sending support logs requires the configured HTTPS SPARK API.');
    }
    if (!config.SERVER_API_USERNAME || !config.SERVER_API_PASSWORD) throw new OperatorError('Router API credentials are missing.');
    const root = base.href.replace(/\/$/, '');
    const post = (suffix: string, body: unknown, token?: string) => fetch(`${root}${suffix}`, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20000),
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(body),
    });
    try {
        const auth = await post('/auth/token', { username: config.SERVER_API_USERNAME, password: config.SERVER_API_PASSWORD });
        if (!auth.ok) throw new OperatorError('SPARK rejected the router credentials.');
        const token = (await auth.json()).accessToken;
        if (typeof token !== 'string' || !token) throw new OperatorError('SPARK did not return a router token.');
        const response = await post('/study/support-logs', { logs }, token);
        if (response.status === 404) throw new OperatorError('The configured SPARK backend does not expose the support log endpoint.');
        if (response.status === 413) throw new OperatorError(attachmentLimitMessage);
        if (response.status === 429) throw new OperatorError('Please wait five minutes before sending logs again.');
        const result = response.ok || response.status === 503
            ? await response.json().catch(() => null)
            : null;
        if (response.status === 503 && result?.message === 'Support email is not configured.') {
            throw new OperatorError('SPARK support email is not configured for this environment. Contact your SPARK administrator.');
        }
        if (response.status === 503 && result?.message === 'The support mail service could not accept the request.') {
            throw new OperatorError('SPARK could not accept the support log request. Email delivery or its rate-limit service may be unavailable; contact your SPARK administrator.');
        }
        if (result?.status !== 'accepted') {
            throw new OperatorError(`SPARK returned HTTP ${response.status} without confirming that the support email was accepted.`);
        }
        return 'SPARK accepted the email for tech_support@innovxcare.ai.';
    } catch (error) {
        if (error instanceof OperatorError) throw error;
        throw new OperatorError('Could not confirm that SPARK accepted the email. Check connectivity before trying again.');
    }
}
