import fs from 'node:fs/promises';
import path from 'node:path';
import { OperatorError } from './local-diagnostics';

/** Ask the running LocalSystem router to send only the files confirmed in the tray. */
export async function sendWindowsSupportLogsThroughService(installDirectory: string, selected?: string): Promise<string> {
    const statusDirectory = path.join(installDirectory, 'update-status');
    let port: number;
    let token: string;
    try {
        port = Number((await fs.readFile(path.join(statusDirectory, 'connectivity-port.txt'), 'utf8')).trim());
        token = (await fs.readFile(path.join(statusDirectory, 'support-ipc', 'support-request-token.txt'), 'utf8')).trim();
    } catch {
        throw new OperatorError('The router service is unavailable for sending support logs. Start the router and try again.');
    }
    if (!Number.isInteger(port) || port < 1 || port > 65535 || !/^[A-Za-z0-9_-]{40,60}$/.test(token)) {
        throw new OperatorError('The router service is unavailable for sending support logs. Start the router and try again.');
    }

    const files = selected ? selected.split(',') : [];
    try {
        const response = await fetch(`http://127.0.0.1:${port}/support-logs`, {
            method: 'POST',
            signal: AbortSignal.timeout(60_000),
            headers: {
                'Content-Type': 'application/json',
                'X-Spark-Router-UI': '1',
                'X-Spark-Router-Token': token,
            },
            body: JSON.stringify({ files }),
        });
        const result = await response.json().catch(() => null) as { message?: unknown; error?: unknown } | null;
        if (typeof result?.message === 'string' && response.ok) return result.message;
        if (typeof result?.error === 'string') throw new OperatorError(result.error);
        throw new OperatorError('The router service could not send the selected logs.');
    } catch (error) {
        if (error instanceof OperatorError) throw error;
        throw new OperatorError('Could not contact the router service to send the logs. Check that it is running and try again.');
    }
}
