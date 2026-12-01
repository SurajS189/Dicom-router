/**
 * A local ownership marker for the router process. TCP ports identify listeners,
 * not the application that owns them; a Windows named pipe disappears with its
 * owner and therefore cannot become stale after a process exits.
 */
import { randomUUID } from 'node:crypto';
import net, { Server } from 'node:net';

export const ROUTER_CONTROL_PIPE = process.platform === 'win32'
    ? '\\\\.\\pipe\\ixc-dicom-router-control'
    : undefined;

export interface RouterControlStatus {
    protocol: 'ixc-router-control/v1';
    pid: number;
    instanceId: string;
    startedAt: string;
    managerPort: number;
}

export interface RouterSingletonOwner {
    owned: true;
    server: Server;
    status: RouterControlStatus;
}

export interface RouterSingletonExisting {
    owned: false;
    status: RouterControlStatus;
}

export type RouterSingleton = RouterSingletonOwner | RouterSingletonExisting;

export interface AcquireRouterSingletonOptions {
    managerPort: number;
    pipePath?: string;
    timeoutMs?: number;
}

function isRouterControlStatus(value: unknown): value is RouterControlStatus {
    if (!value || typeof value !== 'object') return false;
    const status = value as Partial<RouterControlStatus>;
    return status.protocol === 'ixc-router-control/v1'
        && Number.isInteger(status.pid) && Number(status.pid) > 0
        && typeof status.instanceId === 'string' && status.instanceId.length > 0
        && typeof status.startedAt === 'string' && !Number.isNaN(Date.parse(status.startedAt))
        && Number.isInteger(status.managerPort) && Number(status.managerPort) > 0;
}

async function readExistingStatus(pipePath: string, timeoutMs: number): Promise<RouterControlStatus> {
    return new Promise((resolve, reject) => {
        const socket = net.createConnection(pipePath);
        let response = '';
        let settled = false;
        const finish = (error?: Error, status?: RouterControlStatus) => {
            if (settled) return;
            settled = true;
            socket.destroy();
            if (error) reject(error);
            else resolve(status!);
        };

        socket.setTimeout(timeoutMs);
        socket.once('connect', () => socket.write('status\n'));
        socket.on('data', (chunk: Buffer) => {
            response += chunk.toString('utf8');
            const line = response.indexOf('\n');
            if (line < 0) return;
            try {
                const status: unknown = JSON.parse(response.slice(0, line));
                if (!isRouterControlStatus(status)) {
                    finish(new Error('control pipe returned an invalid router status'));
                    return;
                }
                finish(undefined, status);
            } catch {
                finish(new Error('control pipe returned malformed router status'));
            }
        });
        socket.once('timeout', () => finish(new Error(`control pipe did not respond within ${timeoutMs}ms`)));
        socket.once('error', (error) => finish(new Error(`could not query control pipe: ${error.message}`)));
        socket.once('end', () => {
            if (!settled) finish(new Error('control pipe closed without returning router status'));
        });
    });
}

function createControlServer(status: RouterControlStatus): Server {
    return net.createServer((socket) => {
        socket.setEncoding('utf8');
        socket.once('data', () => socket.end(`${JSON.stringify(status)}\n`));
        socket.setTimeout(2_000, () => socket.destroy());
    });
}

/** Claims the local singleton or returns a verified already-running router. */
export async function acquireRouterSingleton(options: AcquireRouterSingletonOptions): Promise<RouterSingleton | undefined> {
    const pipePath = options.pipePath ?? ROUTER_CONTROL_PIPE;
    if (!pipePath) return undefined;

    const status: RouterControlStatus = {
        protocol: 'ixc-router-control/v1',
        pid: process.pid,
        instanceId: randomUUID(),
        startedAt: new Date().toISOString(),
        managerPort: options.managerPort,
    };
    const server = createControlServer(status);

    return new Promise((resolve, reject) => {
        const onError = async(error: Error & { code?: string }) => {
            if (error.code !== 'EADDRINUSE') {
                reject(new Error(`Unable to create router control pipe (${pipePath}): ${error.message}`));
                return;
            }
            try {
                resolve({ owned: false, status: await readExistingStatus(pipePath, options.timeoutMs ?? 2_000) });
            } catch (queryError) {
                reject(new Error(`Router control pipe is occupied but did not identify a healthy IXC router: ${(queryError as Error).message}`));
            }
        };
        server.once('error', onError);
        server.listen(pipePath, () => {
            server.removeListener('error', onError);
            server.on('error', () => undefined);
            resolve({ owned: true, server, status });
        });
    });
}
