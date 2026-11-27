import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import CONSTANT from '../../router-manager/utilities/constant';

const mac = process.platform === 'darwin';
export const windowsRoot = process.env.SystemRoot ?? 'C:\\Windows';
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

export async function serviceAction(label: string, start: boolean): Promise<void> {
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
    const command = `$ErrorActionPreference = 'Stop'; $s = Get-Service -Name '${label}'; ${verb}-Service -InputObject $s; $s.WaitForStatus('${status}', [TimeSpan]::FromSeconds(40))`;
    runServiceCommand(powershell, ['-NoProfile', '-NonInteractive', '-Command', command]);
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
    throw new Error('The router did not become healthy after startup.');
}

// Keep service order consistent for manual stops, config changes and installer upgrades.
export async function stopRouterServices(): Promise<void> {
    await serviceAction(healthService, false);
    await serviceAction(routerService, false);
}
