import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import cron from 'node-cron';
import { checkModality, cloudStatus, connectivityStatus, editModalities, modalitySnapshot, OperatorError, readConfig, verifyModalities } from './local-diagnostics';
import { runUpdate, updateAction } from './router-update';
import { listSupportLogs, sendSupportLogs } from './support-logs';
import CONSTANT from '../../router-manager/utilities/constant';

const mac = process.platform === 'darwin';
const installDir = path.dirname(process.execPath);
const windows = process.env.SystemRoot ?? 'C:\\Windows';
// WinSW runs as LocalSystem. An elevated tray command still runs under the interactive administrator.
const serviceHome = mac ? os.homedir() : path.join(windows, 'System32', 'config', 'systemprofile');
const config = path.join(serviceHome, '.spark-dicom-router', 'config.json');
const backup = `${config}.previous`;
const router = mac ? 'com.ixc.router' : 'IXCRouter';
const monitor = mac ? 'com.ixc.router.health' : 'IXCRouterHealth';

function run(program: string, args: string[]): string {
    return execFileSync(program, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, timeout: 60_000 }).trim();
}

function plist(label: string): string {
    return `/Library/LaunchDaemons/${label}.plist`;
}

function configPort(contents: string): number {
    const value = JSON.parse(contents);
    if (!value || Array.isArray(value) || typeof value !== 'object') {
        throw new Error('Select a router configuration JSON object.');
    }
    for (const key of ['ORTHANC_MANAGER_PORT', 'FHIR_PORT', 'HL7_PORT', 'LABMAT_PORT']) {
        const port = value[key];
        if (port !== undefined && (!Number.isInteger(port) || port < 1 || port > 65535)) {
            throw new Error(`${key} must be an integer between 1 and 65535.`);
        }
    }
    if (value.HEALTH_CHECK_CRON_SCHEDULE !== undefined && (typeof value.HEALTH_CHECK_CRON_SCHEDULE !== 'string' || !cron.validate(value.HEALTH_CHECK_CRON_SCHEDULE))) {
        throw new Error('HEALTH_CHECK_CRON_SCHEDULE must be a valid cron schedule.');
    }
    return value.ORTHANC_MANAGER_PORT ?? CONSTANT.ORTHANC.PORT;
}

function writeConfig(contents: string): void {
    // Stage alongside config.json so the final rename stays on the same filesystem.
    const temporary = fs.mkdtempSync(path.join(path.dirname(config), '.replace-'));
    try {
        const staged = path.join(temporary, 'config.json');
        fs.writeFileSync(staged, contents, { mode: 0o600 });
        fs.renameSync(staged, config);
    } finally {
        fs.rmSync(temporary, { recursive: true });
    }
}

async function editConfig(operation: string, selected?: string): Promise<string> {
    if (operation === 'support-list') return JSON.stringify(await listSupportLogs(path.dirname(config)));
    if (operation === 'support-send') return sendSupportLogs(readConfig(fs.readFileSync(config, 'utf8')), path.dirname(config), selected);
    if (['modalities', 'cloud', 'connectivity', 'echo', 'verify-modalities'].includes(operation)) {
        const current = readConfig(fs.readFileSync(config, 'utf8'));
        if (operation === 'modalities') return JSON.stringify(modalitySnapshot(current));
        if (operation === 'cloud') return cloudStatus(current);
        if (operation === 'connectivity') return JSON.stringify(await connectivityStatus(current));
        if (operation === 'verify-modalities') return verifyModalities(current);
        return checkModality(current, selected ?? '');
    }
    if (operation === 'current') {
        const current = JSON.parse(fs.readFileSync(config, 'utf8'));
        const port = Number(current.ORTHANC_MANAGER_PORT ?? CONSTANT.ORTHANC.PORT);
        if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('The current ORTHANC_MANAGER_PORT is invalid.');
        return String(port);
    }
    if (['validate', 'install', 'validate-modalities', 'install-modalities'].includes(operation)) {
        const contents = operation.endsWith('-modalities') ? editModalities(readConfig(fs.readFileSync(config, 'utf8')), selected!) : fs.readFileSync(selected!, 'utf8');
        let port: number;
        try {
            port = configPort(contents);
        } catch (error) {
            if (error instanceof SyntaxError) throw new Error('The selected file is not valid JSON.');
            throw error;
        }
        if (operation.startsWith('install')) {
            // Exclusive creation preserves a backup left behind by an earlier failed recovery.
            if (fs.existsSync(backup)) {
                throw new OperatorError(
                    `A configuration backup from an earlier failed replacement exists at ${backup}. Check that ${config} is the configuration you want, then delete the backup and try again.`,
                );
            }
            fs.writeFileSync(backup, fs.readFileSync(config), { flag: 'wx', mode: 0o600 });
            try {
                writeConfig(contents);
            } catch (error) {
                fs.unlinkSync(backup);
                throw error;
            }
        }
        return String(port);
    }
    if (operation === 'restore') {
        writeConfig(fs.readFileSync(backup, 'utf8'));
    } else if (operation === 'finish') {
        fs.unlinkSync(backup);
    }
    return '';
}

async function editAsServiceUser(operation: string, selected?: string): Promise<string> {
    if (!mac) {
        return editConfig(operation, selected);
    }
    // Only launchctl needs root on macOS. Use the daemon's account for access to its home.
    const name = run('/usr/bin/plutil', ['-extract', 'UserName', 'raw', plist(router)]);
    if (!name || name === 'root') throw new Error('The router service account is missing.');
    const executable = path.basename(installDir).startsWith('.router-update-stage-') ? path.join(path.dirname(installDir), 'ixc-router-control') : process.execPath;
    const args = ['-H', '-u', name, '--', executable, 'config', operation];
    if (selected) args.push(selected);
    try {
        return run('/usr/bin/sudo', args);
    } catch (error) {
        // The child prints only OperatorError messages, so relay them instead of the generic failure.
        if (error && typeof error === 'object' && 'stderr' in error && typeof error.stderr === 'string' && error.stderr.trim()) {
            throw new OperatorError(error.stderr.trim());
        }
        if (operation === 'validate') throw new OperatorError('Could not validate the selected configuration.');
        throw error;
    }
}

function macJobExists(label: string): boolean {
    try {
        run('/bin/launchctl', ['print', `system/${label}`]);
        return true;
    } catch {
        return false;
    }
}

async function serviceAction(label: string, start: boolean): Promise<void> {
    if (mac) {
        const loaded = macJobExists(label);
        if (start && !loaded) {
            run('/bin/launchctl', ['bootstrap', 'system', plist(label)]);
        } else if (!start && loaded) {
            run('/bin/launchctl', ['bootout', `system/${label}`]);
            // launchd can still own the label after bootout returns.
            const deadline = Date.now() + 40_000;
            while (macJobExists(label)) {
                if (Date.now() >= deadline) throw new Error(`Timed out unloading ${label}.`);
                await delay(250);
            }
        }
        return;
    }
    const powershell = path.join(windows, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const verb = start ? 'Start' : 'Stop';
    const status = start ? 'Running' : 'Stopped';
    const command = `$ErrorActionPreference = 'Stop'; $s = Get-Service -Name '${label}'; ${verb}-Service -InputObject $s; $s.WaitForStatus('${status}', [TimeSpan]::FromSeconds(40))`;
    run(powershell, ['-NoProfile', '-NonInteractive', '-Command', command]);
}

async function waitForHealth(port: string): Promise<void> {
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

async function waitForModalities(): Promise<void> {
    const deadline = Date.now() + CONSTANT.ROUTER_HEALTH_CHECK.RESTART_TIMEOUT_MS;
    while (Date.now() < deadline) {
        if (await editAsServiceUser('verify-modalities').then(value => value === 'ok', () => false)) return;
        await delay(1000);
    }
    throw new OperatorError('Orthanc did not load the expected modality configuration.');
}

async function manage(action: string, selected?: string): Promise<void> {
    // Multiple login sessions can open a tray, so serialize maintenance in the shared install directory.
    const lock = path.join(installDir, '.router-control.lock');
    try {
        fs.mkdirSync(lock);
    } catch {
        throw new OperatorError(`Another router maintenance operation is in progress. If none is, an interrupted run left ${lock}; delete that folder as an administrator and try again.`);
    }
    const modalityChange = action === 'save-modalities';
    let changed = false;
    let maintenanceStarted = false;
    try {
        if (action === 'stop') {
            // The health checker must stay down while the operator has the router stopped.
            await serviceAction(monitor, false);
            await serviceAction(router, false);
            return;
        }
        if (action === 'start') {
            const port = await editAsServiceUser('current');
            // If the router stopped on its own, suspend the checker during this manual start too.
            await serviceAction(monitor, false);
            await serviceAction(router, true);
            await waitForHealth(port);
            await serviceAction(monitor, true);
            return;
        }
        // Reject invalid input before downtime. The install step validates the bytes it actually writes.
        if (selected) await editAsServiceUser(modalityChange ? 'validate-modalities' : 'validate', selected);
        maintenanceStarted = true;
        // Stop the checker first so it cannot restart the router during maintenance.
        await serviceAction(monitor, false);
        await serviceAction(router, false);
        const port = selected ? await editAsServiceUser(modalityChange ? 'install-modalities' : 'install', selected) : '';
        changed = Boolean(selected);
        await serviceAction(router, true);
        // Keep the backup until the router answers on the candidate's port and the checker is restarted.
        if (changed) await waitForHealth(port);
        if (modalityChange) await waitForModalities();
        await serviceAction(monitor, true);
        if (changed) {
            // The new configuration is live and healthy. A failure to delete the backup must not roll it back;
            // the leftover backup is reported by the next replacement.
            try {
                await editAsServiceUser('finish');
            } catch {
                // Intentionally ignored.
            }
        }
    } catch (error) {
        if (!maintenanceStarted) throw error;
        try {
            await serviceAction(monitor, false);
            await serviceAction(router, false);
            if (changed) await editAsServiceUser('restore');
            await serviceAction(router, true);
            if (changed && modalityChange) {
                await waitForHealth(await editAsServiceUser('current'));
                await waitForModalities();
            }
            await serviceAction(monitor, true);
            if (changed) await editAsServiceUser('finish');
        } catch {
            throw new Error('Service recovery failed. Contact support before retrying. Any previous configuration backup has been kept.');
        }
        throw new Error(changed ? 'The new configuration failed startup. The previous configuration was restored.' : 'Router maintenance failed. The services were started again.');
    } finally {
        fs.rmdirSync(lock);
    }
}

async function main(): Promise<void> {
    const [, , action, argument, selected, previous] = process.argv;
    const healthy = async() => waitForHealth(await editAsServiceUser('current'));
    if (action === 'config' && mac && process.getuid?.() !== 0) {
        if (!['current', 'validate', 'install', 'restore', 'finish', 'modalities', 'cloud', 'connectivity', 'echo', 'validate-modalities', 'install-modalities', 'verify-modalities', 'support-list', 'support-send'].includes(argument))
            throw new Error('Invalid configuration operation.');
        console.log(await editConfig(argument, selected));
    } else if (['check-update', 'install-update', 'auto-update', 'update-status'].includes(action)) {
        console.log(await updateAction(installDir, action, healthy));
    } else if (action === 'run-update') {
        await runUpdate(Number(argument), selected, previous, {
            stop: async() => {
                await serviceAction(monitor, false);
                await serviceAction(router, false);
            },
            healthy,
        });
    } else if (['modalities', 'cloud', 'connectivity', 'echo', 'support-list', 'support-send'].includes(action)) {
        console.log(await editAsServiceUser(action, argument));
    } else if (action === 'save-modalities' && argument) {
        await manage(action, argument);
    } else if (['start', 'stop', 'restart'].includes(action) || (action === 'replace' && argument && path.isAbsolute(argument))) {
        await manage(action, action === 'replace' ? argument : undefined);
    } else {
        throw new Error('Invalid router maintenance command.');
    }
}

main().catch((error: unknown) => {
    // Child output may contain local paths or configuration details.
    const safe = error instanceof OperatorError || (error instanceof Error && error.constructor === Error && !('status' in error) && !('code' in error));
    console.error(safe ? (error as Error).message : 'Router maintenance could not access the service or configuration.');
    process.exitCode = 1;
});
