/* eslint-disable no-unused-vars -- parameter names in the type signatures document the arguments */
/**
 * @file heartbeat.ts
 * @description Sends the router's service status to the cloud every 2 minutes
 *              (PUT /study/heartbeat). The response can carry remote commands, which are
 *              handed to the registered handler. Outbound only: no inbound ports.
 */
import type { ServiceStatus } from './heartbeat-status';

export interface RemoteCommand {
    id: string;
    action: string;
}

export interface HeartbeatResponse {
    commands?: RemoteCommand[];
}

export type HeartbeatSender = (body: ServiceStatus[]) => Promise<HeartbeatResponse>;

const DEFAULT_INTERVAL_MS = 120_000;

let commandHandler: ((commands: RemoteCommand[]) => Promise<void>) | null = null;

export function onRemoteCommands(handler: (commands: RemoteCommand[]) => Promise<void>): void {
    commandHandler = handler;
}

/** Real sender. Config and the authenticated HTTP client load here, not at import, so tests stay free of them. */
export async function putHeartbeat(body: ServiceStatus[]): Promise<HeartbeatResponse> {
    const { ENVIRONMENT } = await import('../configuration-manager');
    const { axiosInstance, CONSTANT } = await import('../utilities');
    const apiBase = ENVIRONMENT.SERVER_API_URL || CONSTANT.SERVER_API_URL;
    const response = await axiosInstance.put(`${apiBase}/study/heartbeat`, body);
    return response.data ?? {};
}

export function startHeartbeat(
    getStatuses: () => ServiceStatus[],
    intervalMs = DEFAULT_INTERVAL_MS,
    send: HeartbeatSender = putHeartbeat,
    onSent?: () => void,
): { stop(): void } {
    const tick = async() => {
        try {
            const response = await send(getStatuses());
            onSent?.();
            if (response.commands?.length && commandHandler) {
                await commandHandler(response.commands);
            }
        } catch (err) {
            // A failed send is skipped; the next tick tries again.
            console.warn('heartbeat send failed:', err instanceof Error ? err.message : err);
        }
    };
    const timer = setInterval(tick, intervalMs);
    return { stop: () => clearInterval(timer) };
}
