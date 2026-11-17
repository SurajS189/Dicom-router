/**
 * @file heartbeat-service.ts
 * @description Starts the heartbeat from bootstrap: reports service status and the reason
 *              for the last restart (once), and runs approved remote commands.
 */
import os from 'os';
import { CONSTANT, loggerService } from '../utilities';
import { defaultLastStopFile, takeLastStop } from '../../health-checker/restart-reason';
import { markOk, snapshot, ServiceStatus } from './heartbeat-status';
import { onRemoteCommands, startHeartbeat } from './heartbeat';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { runApproved, ActionHandlers } from './remote-commands';

const run = promisify(execFile);

/** Only the actions that can run on this build. The rest report "not available". */
const handlers: ActionHandlers = {
    // Windows service restart. sc.exe is only present on Windows; elsewhere the call fails and is reported.
    'restart-service': async() => {
        await run('sc.exe', ['stop', 'IXCRouter']).catch(() => undefined);
        await run('sc.exe', ['start', 'IXCRouter']);
        return 'restarted IXCRouter';
    },
};

export function startRouterHeartbeat(): void {
    const lastStopFile = defaultLastStopFile(CONSTANT.CONFIGURATION.DEFAULT_CONFIG_DIR_NAME, os.homedir());
    // A corrupt last-stop.json must not stop the router from booting.
    let pendingLastStop: ReturnType<typeof takeLastStop> = null;
    try {
        pendingLastStop = takeLastStop(lastStopFile);
    } catch (err) {
        loggerService.warn(`heartbeat: could not read last-stop file: ${err instanceof Error ? err.message : err}`);
    }

    startHeartbeat(
        () => {
            // The router is alive if it is ticking, so it is refreshed on every tick.
            markOk('router');
            const stopped: ServiceStatus[] = pendingLastStop
                ? [{ serviceName: 'lastStop', status: 'crashed', lastUptime: pendingLastStop.at, message: pendingLastStop.reason }]
                : [];
            return [...stopped, ...snapshot()];
        },
        undefined,
        undefined,
        // Cleared only after the cloud has accepted a heartbeat, so a failed first send keeps the restart reason.
        () => { pendingLastStop = null; },
    );

    onRemoteCommands(async(commands) => {
        for (const command of commands) {
            const result = await runApproved(command, handlers);
            loggerService.info(`remote command ${command.action}: ${result.ok ? 'ok' : 'failed'} — ${result.message}`);
        }
    });
}
