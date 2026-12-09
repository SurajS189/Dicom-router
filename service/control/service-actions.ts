import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { OperatorError } from './local-diagnostics';
import CONSTANT from '../../router-manager/utilities/constant';

const mac = process.platform === 'darwin';
export const windowsRoot = process.env.SystemRoot ?? 'C:\\Windows';
export const windowsServiceConfig = path.join(windowsRoot, 'System32', 'config', 'systemprofile', '.spark-dicom-router', 'config.json');
export const routerService = mac ? 'com.ixc.router' : 'IXCRouter';
export const healthService = mac ? 'com.ixc.router.health' : 'IXCRouterHealth';

export function runServiceCommand(program: string, args: string[]): string {
    return execFileSync(program, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, timeout: 60_000 }).trim();
}

export function daemonPlist(label: string): string {
    return `/Library/LaunchDaemons/${label}.plist`;
}

function macJobExists(label: string): boolean {
    try {
        runServiceCommand('/bin/launchctl', ['print', `system/${label}`]);
        return true;
    } catch {
        return false;
    }
}

async function changeServiceState(label: string, start: boolean): Promise<void> {
    if (mac) {
        const loaded = macJobExists(label);
        if (start && !loaded) {
            runServiceCommand('/bin/launchctl', ['bootstrap', 'system', daemonPlist(label)]);
        } else if (!start && loaded) {
            runServiceCommand('/bin/launchctl', ['bootout', `system/${label}`]);
            // launchd can still own the label after bootout returns.
            const deadline = Date.now() + 40_000;
            while (macJobExists(label)) {
                if (Date.now() >= deadline) throw new Error(`Timed out unloading ${label}.`);
                await delay(250);
            }
        }
        return;
    }
    const powershell = path.join(windowsRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const verb = start ? 'Start' : 'Stop';
    const status = start ? 'Running' : 'Stopped';
    const command = `$ErrorActionPreference = 'Stop'; $s = Get-Service -Name '${label}'; ${verb}-Service -InputObject $s; try { $s.WaitForStatus('${status}', [TimeSpan]::FromSeconds(40)) } catch { exit 124 }`;
    runServiceCommand(powershell, ['-NoProfile', '-NonInteractive', '-Command', command]);
}

export async function serviceAction(label: string, start: boolean): Promise<void> {
    try {
        await changeServiceState(label, start);
    } catch (error) {
        const service = label === healthService ? 'router health checker' : 'router service';
        const verb = start ? 'start' : 'stop';
        const timedOut = (error as NodeJS.ErrnoException).code === 'ETIMEDOUT' ||
            (error as { status?: number }).status === 124 ||
            (error instanceof Error && /^Timed out unloading/.test(error.message));
        throw new OperatorError(timedOut
            ? `The ${service} did not ${verb} before the timeout. Check the service state before retrying.`
            : `The operating system could not ${verb} the ${service}. Check its service status before retrying.`);
    }
}

export async function waitForHealth(port: string): Promise<void> {
    const deadline = Date.now() + CONSTANT.ROUTER_HEALTH_CHECK.RESTART_TIMEOUT_MS;
    while (Date.now() < deadline) {
        try {
            const response = await fetch(`http://127.0.0.1:${port}${CONSTANT.ROUTER_HEALTH_CHECK.HEALTH_ENDPOINT}`, { signal: AbortSignal.timeout(1500) });
            if (response.ok && (await response.text()) === 'Router is healthy.') return;
        } catch {
            // The router may still be starting.
        }
        await delay(1000);
    }
    throw new OperatorError('The router did not become healthy before the startup timeout.');
}

// Keep service order consistent for manual stops, config changes and installer upgrades.
export async function stopRouterServices(): Promise<void> {
    await serviceAction(healthService, false);
    await serviceAction(routerService, false);
}
