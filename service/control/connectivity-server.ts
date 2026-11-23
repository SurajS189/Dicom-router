import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { connectivityStatus } from './local-diagnostics';

const minInterval = 30_000;

export async function startConnectivityServer(
    directory: string,
    check: () => ReturnType<typeof connectivityStatus>,
) {
    let lastCheck = 0;
    let result: ReturnType<typeof connectivityStatus> | undefined;
    const server = createServer(async(request, response) => {
        const address = server.address();
        // This endpoint is local, read-only and isolated from the router's clinical HTTP listeners.
        if (!address || typeof address === 'string' || request.headers.host !== `127.0.0.1:${address.port}` ||
            request.headers.origin || request.headers['x-spark-router-ui'] !== '1' ||
            request.method !== 'GET' || request.url !== '/connectivity') {
            response.writeHead(404).end();
            return;
        }
        if (!result || Date.now() - lastCheck >= minInterval) {
            result = Promise.resolve().then(check).finally(() => {
                lastCheck = Date.now();
            });
            // Every request shares this promise until the check completes.
            lastCheck = Number.POSITIVE_INFINITY;
        }
        try {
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
