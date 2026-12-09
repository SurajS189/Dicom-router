import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { connectivityStatus, OperatorError, refreshConnectivity, type RouterEndpointInfo } from './local-diagnostics';

const minInterval = 30_000;

export async function startConnectivityServer(
    directory: string,
    check: () => ReturnType<typeof connectivityStatus>,
    // eslint-disable-next-line no-unused-vars -- The base rule treats function type parameters as unused values.
    refresh?: (_target: string, _snapshot: Awaited<ReturnType<typeof connectivityStatus>>) => ReturnType<typeof refreshConnectivity>,
    // eslint-disable-next-line no-unused-vars -- The base rule treats function type parameters as unused values.
    sendSupportLogs?: (_files: string[]) => Promise<string>,
    endpoint?: () => Promise<RouterEndpointInfo>,
) {
    const instanceId = randomUUID();
    let lastCheck = 0;
    let result: ReturnType<typeof connectivityStatus> | undefined;
    let refreshing = false;
    let sendingSupportLogs = false;
    const tokenDirectory = path.join(directory, 'support-ipc');
    const tokenPath = path.join(tokenDirectory, 'support-request-token.txt');
    let supportToken: Buffer | undefined;
    if (process.platform === 'win32' && sendSupportLogs) {
        const temporary = `${tokenPath}.${randomUUID()}.tmp`;
        const token = randomBytes(32);
        try {
            await fs.mkdir(tokenDirectory, { recursive: true });
            // The service runs as LocalSystem; only LocalSystem and Administrators may read
            // this per-service-session capability. The tray launches its helper elevated before use.
            const icacls = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'icacls.exe');
            // Secure the directory before creating any token file so inherited install-folder
            // permissions never expose the capability to standard users.
            execFileSync(icacls, [tokenDirectory, '/inheritance:r', '/grant:r', '*S-1-5-18:(OI)(CI)(F)', '*S-1-5-32-544:(OI)(CI)(RX)'], {
                windowsHide: true,
                stdio: ['ignore', 'ignore', 'pipe'],
                timeout: 5_000,
            });
            await fs.rm(tokenPath, { force: true });
            await fs.writeFile(temporary, token.toString('base64url'), { encoding: 'utf8', flag: 'wx' });
            execFileSync(icacls, [temporary, '/inheritance:r', '/grant:r', '*S-1-5-18:(F)', '*S-1-5-32-544:(R)'], {
                windowsHide: true,
                stdio: ['ignore', 'ignore', 'pipe'],
                timeout: 5_000,
            });
            await fs.rename(temporary, tokenPath);
            supportToken = Buffer.from(token.toString('base64url'));
        } catch {
            await fs.rm(temporary, { force: true }).catch(() => undefined);
            await fs.rm(tokenPath, { force: true }).catch(() => undefined);
            // Keep read-only connectivity checks available if the support IPC ACL cannot be secured.
        }
    }

    const server = createServer(async(request, response) => {
        const address = server.address();
        const remote = request.socket.remoteAddress;
        const isLoopback = remote === '127.0.0.1' || remote === '::ffff:127.0.0.1' || remote === '::1';
        // This endpoint is local and isolated from the router's clinical HTTP listeners.
        if (!address || typeof address === 'string' || request.headers.host !== `127.0.0.1:${address.port}` ||
            !isLoopback || request.headers.origin || request.headers['x-spark-router-ui'] !== '1' || !request.url) {
            response.writeHead(404).end();
            return;
        }
        const [pathname, query] = request.url.split('?', 2);
        if (request.method === 'GET' && pathname === '/endpoint' && query === undefined && endpoint) {
            try {
                response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                response.end(JSON.stringify({ ...await endpoint(), instanceId }));
            } catch {
                response.writeHead(503).end();
            }
            return;
        }
        if (request.method === 'POST' && pathname === '/support-logs' && sendSupportLogs && supportToken) {
            if (query !== undefined || request.headers['content-type'] !== 'application/json' ||
                typeof request.headers['x-spark-router-token'] !== 'string') {
                response.writeHead(404).end();
                return;
            }
            const presentedToken = Buffer.from(request.headers['x-spark-router-token']);
            if (presentedToken.length !== supportToken.length || !timingSafeEqual(presentedToken, supportToken)) {
                response.writeHead(404).end();
                return;
            }
            if (sendingSupportLogs) {
                response.writeHead(429, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: 'A support-log upload is already in progress.' }));
                return;
            }
            try {
                const chunks: Buffer[] = [];
                let bodyBytes = 0;
                for await (const chunk of request) {
                    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
                    bodyBytes += bytes.length;
                    if (bodyBytes > 8_192) throw new Error('Request body is too large.');
                    chunks.push(bytes);
                }
                const payload: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
                const files = (payload as { files?: unknown })?.files;
                if (!payload || typeof payload !== 'object' || Array.isArray(payload) ||
                    Object.keys(payload).length !== 1 || !Array.isArray(files) || files.length > 10 ||
                    files.some((file) => typeof file !== 'string' || file.length > 255)) {
                    response.writeHead(400, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: 'Invalid support-log request.' }));
                    return;
                }
                sendingSupportLogs = true;
                try {
                    const message = await sendSupportLogs(files as string[]);
                    response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                    response.end(JSON.stringify({ message }));
                } finally {
                    sendingSupportLogs = false;
                }
            } catch (error) {
                response.writeHead(400, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
                response.end(JSON.stringify({
                    error: error instanceof OperatorError ? error.message : 'The router could not send the selected logs.',
                }));
            }
            return;
        }
        // Connectivity diagnostics are read-only and serve the main window.
        if (request.method !== 'GET') {
            response.writeHead(404).end();
            return;
        }
        const target = new URLSearchParams(query).get('refresh');
        if (pathname !== '/connectivity' || (query !== undefined && (target === null || !refresh))) {
            response.writeHead(404).end();
            return;
        }
        try {
            if (!refreshing && (!result || (target === null && Date.now() - lastCheck >= minInterval))) {
                result = Promise.resolve().then(check).finally(() => {
                    lastCheck = Date.now();
                });
                // Regular refreshes share the full check until it completes.
                lastCheck = Number.POSITIVE_INFINITY;
            }
            if (target !== null && refresh) {
                // Serialize explicit probes so repeated clicks cannot fan out DICOM or cloud requests.
                if (refreshing) {
                    response.writeHead(429).end();
                    return;
                }
                if (!result) throw new Error('Connectivity check did not start.');
                refreshing = true;
                try {
                    const updated = await refresh(target, await result);
                    if (!updated) {
                        response.writeHead(404).end();
                        return;
                    }
                    result = Promise.resolve(updated);
                } finally {
                    refreshing = false;
                }
            }
            const data = await result;
            response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
            response.end(JSON.stringify(data));
        } catch {
            response.writeHead(503).end();
        }
    });
    server.once('close', () => {
        void fs.rm(tokenPath, { force: true }).catch(() => undefined);
    });
    server.maxConnections = 32;
    await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => {
            server.removeListener('error', reject);
            resolve();
        });
    });
    const address = server.address();
    if (!address || typeof address === 'string') {
        server.close();
        throw new Error('Could not determine the connectivity listener address.');
    }
    const temporary = path.join(directory, randomUUID());
    try {
        await fs.writeFile(temporary, String(address.port), { mode: 0o644, flag: 'wx' });
        await fs.rename(temporary, path.join(directory, 'connectivity-port.txt'));
    } catch (error) {
        server.close();
        throw error;
    } finally {
        await fs.rm(temporary, { force: true });
    }
    server.unref();
    return server;
}
