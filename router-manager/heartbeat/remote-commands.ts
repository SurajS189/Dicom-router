/**
 * @file remote-commands.ts
 * @description The fixed list of remote actions the cloud may ask a router to run.
 *              Anything not on the list is rejected and reported. Nothing here runs
 *              arbitrary code or touches study or patient records.
 */
import type { RemoteCommand } from './heartbeat';

export const APPROVED_ACTIONS = [
    'restart-service',
    'reapply-folder-permissions',
    'refetch-config',
    'run-recheck',
    'reregister-service',
] as const;

export type ApprovedAction = (typeof APPROVED_ACTIONS)[number];

export interface CommandResult {
    id: string;
    ok: boolean;
    message: string;
}

export type ActionHandlers = Partial<Record<ApprovedAction, () => Promise<string>>>;

export async function runApproved(command: RemoteCommand, handlers: ActionHandlers = {}): Promise<CommandResult> {
    const action = command.action as ApprovedAction;
    if (!APPROVED_ACTIONS.includes(action)) {
        return { id: command.id, ok: false, message: `action "${command.action}" is not approved` };
    }
    const handler = handlers[action];
    if (!handler) {
        return { id: command.id, ok: false, message: `action "${action}" is not available on this build` };
    }
    try {
        return { id: command.id, ok: true, message: await handler() };
    } catch (err) {
        return { id: command.id, ok: false, message: err instanceof Error ? err.message : String(err) };
    }
}
