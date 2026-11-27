import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { connectivityStatus, refreshConnectivity } from './local-diagnostics';

const minInterval = 30_000;

export async function startConnectivityServer(
    directory: string,
    check: () => ReturnType<typeof connectivityStatus>,
    // eslint-disable-next-line no-unused-vars -- The base rule treats function type parameters as unused values.
    refresh?: (_target: string, _snapshot: Awaited<ReturnType<typeof connectivityStatus>>) => ReturnType<typeof refreshConnectivity>,
) {
    let lastCheck = 0;
    let result: ReturnType<typeof connectivityStatus> | undefined;
    let refreshing = false;
    const server = createServer(async(request, response) => {
        const address = server.address();
        // This endpoint is local, read-only and isolated from the router's clinical HTTP listeners.
        if (!address || typeof address === 'string' || request.headers.host !== `127.0.0.1:${address.port}` ||
            request.headers.origin || request.headers['x-spark-router-ui'] !== '1' ||
            request.method !== 'GET' || !request.url) {
            response.writeHead(404).end();
            return;
        }
        const [pathname, query] = request.url.split('?', 2);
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
