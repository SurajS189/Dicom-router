import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import CONSTANT from '../../router-manager/utilities/constant';
import { OperatorError } from './local-diagnostics';
import { loadWindowsUpdateSettings, runUpdate, updateAction } from './router-update';
import { healthService, routerService, serviceAction, stopRouterServices, waitForHealth, runServiceCommand, windowsRoot } from './service-actions';
import { editAsServiceUser, editConfig, initializeWindowsUpdateSettings, isConfigOperation, isTrayConfigAction, saveWindowsUpdateSettings } from './service-configuration';
import { sendWindowsSupportLogsThroughService } from './support-log-client';
import { recoverAfterMaintenanceFailure } from './router-recovery';

const installDir = path.dirname(process.execPath);

function stopManagedOrthancForConfigChange(): void {
    if (process.platform !== 'win32') return;
    const powershell = path.join(windowsRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    try {
        // WinSW can exit the router before its asynchronous signal handler stops detached Orthanc.
        runServiceCommand(powershell, [
            '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
            '-File', path.join(installDir, 'install-services.ps1'), '-OrthancOnly',
        ]);
    } catch {
        throw new OperatorError('The managed Orthanc process could not be stopped before applying the configuration.');
    }
}

async function waitForModalities(): Promise<void> {
    const deadline = Date.now() + CONSTANT.ROUTER_HEALTH_CHECK.RESTART_TIMEOUT_MS;
    let detail = '';
    while (Date.now() < deadline) {
        try {
            if (await editAsServiceUser('verify-modalities') === 'ok') return;
            detail = '';
        } catch (error) {
            detail = error instanceof OperatorError ? error.message : 'The Orthanc modality lookup failed.';
        }
        await delay(1000);
    }
    throw new OperatorError(`Orthanc did not load the expected modality configuration.${detail ? ` ${detail}` : ''}`);
}

function registerWindowsUpdateSchedule(): void {
    const powershell = path.join(windowsRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    runServiceCommand(powershell, [
        '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
        '-File', path.join(installDir, 'install-update-task.ps1'), '-InstallDir', installDir,
    ]);
}

async function manage(action: string, selected?: string, verifyTarget?: string): Promise<string | undefined> {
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
            try {
                await stopRouterServices();
            } catch (error) {
                try {
                    // Leave a recovery path available if the router did not stop cleanly.
                    await serviceAction(healthService, true);
                } catch {
                    throw new OperatorError(`${(error as Error).message} The health checker could not be restarted.`);
                }
                throw new OperatorError(`${(error as Error).message} The health checker was restarted.`);
            }
            return undefined;
        }
        if (action === 'start') {
            const port = await editAsServiceUser('current');
            // If the router stopped on its own, suspend the checker during this manual start too.
            await serviceAction(healthService, false);
            try {
                await serviceAction(routerService, true);
                await waitForHealth(port);
            } finally {
                await serviceAction(healthService, true);
            }
            return undefined;
        }
        // Reject invalid input before downtime. The install step validates the bytes it actually writes.
        if (selected) await editAsServiceUser(modalityChange ? 'validate-modalities' : 'validate', selected);
        maintenanceStarted = true;
        // Stop the checker first so it cannot restart the router during maintenance.
        await stopRouterServices();
        if (selected) stopManagedOrthancForConfigChange();
        const port = selected ? await editAsServiceUser(modalityChange ? 'install-modalities' : 'install', selected) : '';
        changed = Boolean(selected);
        await serviceAction(routerService, true);
        // Keep the backup until the router answers on the candidate's port and the checker is restarted.
        if (changed) await waitForHealth(port);
        if (modalityChange) await waitForModalities();
        await serviceAction(healthService, true);
        // Keep the maintenance lock through verification so the test uses the configuration just installed.
        let verification: string | undefined;
        if (verifyTarget) {
            try {
                const { revision } = JSON.parse(await editAsServiceUser('modalities'));
                const result = await editAsServiceUser('echo-result', verifyTarget)
                    .then(value => JSON.parse(value))
                    .catch(() => ({ connected: null, detail: 'Could not run the DICOM verification.' }));
                verification = JSON.stringify({ revision, result });
            } catch {
                // Optional diagnostics must never undo a configuration that passed its startup checks.
                verification = JSON.stringify({
                    revision: null,
                    result: { connected: null, detail: 'The changes were saved. Reopen Manage Modalities to refresh and test.' },
                });
            }
        }
        if (changed && modalityChange) await editAsServiceUser('queue-modality-sync');
        if (changed && !modalityChange && process.platform === 'win32') {
            try {
                registerWindowsUpdateSchedule();
            } catch {
                throw new OperatorError('The Windows update schedule could not be applied.');
            }
        }
        if (changed) {
            // The new configuration is live and healthy. A failure to delete the backup must not roll it back;
            // the leftover backup is reported by the next replacement.
            try {
                await editAsServiceUser('finish');
            } catch {
                // Intentionally ignored.
            }
        }
        return verification;
    } catch (error) {
        if (!maintenanceStarted) throw error;
        try {
            await recoverAfterMaintenanceFailure({
                changed,
                stopServices: stopRouterServices,
                stopOrthanc: stopManagedOrthancForConfigChange,
                restore: async() => { await editAsServiceUser('restore'); },
                startRouter: async() => { await serviceAction(routerService, true); },
                verify: async() => {
                    await waitForHealth(await editAsServiceUser('current'));
                    if (modalityChange) await waitForModalities();
                },
                startChecker: async() => { await serviceAction(healthService, true); },
                finish: async() => { await editAsServiceUser('finish'); },
                reportStopFailure: () => console.error('Managed Orthanc could not be stopped during recovery; continuing with configuration restoration.'),
            });
        } catch {
            const cause = error instanceof OperatorError ? ` ${error.message}` : '';
            throw new OperatorError(`Service recovery could not be verified.${cause} Check the service status before retrying. Any previous configuration backup has been kept.`);
        }
        const result = changed ? 'The new configuration could not be applied. The previous configuration was restored.' : 'Router maintenance failed. The services were started again.';
        throw new OperatorError(error instanceof OperatorError ? `${result} ${error.message}` : result);
    } finally {
        fs.rmdirSync(lock);
    }
}

async function main(): Promise<void> {
    const [, , action, argument, selected, previous, recovery] = process.argv;
    const healthy = async() => waitForHealth(await editAsServiceUser('current'));
    if (action === 'config' && process.platform === 'darwin' && process.getuid?.() !== 0) {
        if (!isConfigOperation(argument)) throw new OperatorError('Invalid configuration operation.');
        console.log(await editConfig(argument, selected));
    } else if (['check-update', 'install-update', 'auto-update', 'update-status'].includes(action)) {
        console.log(await updateAction(installDir, action, healthy, argument));
    } else if (process.platform === 'win32' && action === 'initialize-update-settings') {
        initializeWindowsUpdateSettings();
    } else if (process.platform === 'win32' && action === 'update-settings') {
        console.log(JSON.stringify(await loadWindowsUpdateSettings(installDir)));
    } else if (process.platform === 'win32' && action === 'save-update-settings') {
        const lock = path.join(installDir, '.router-control.lock');
        try {
            fs.mkdirSync(lock);
        } catch {
            throw new OperatorError('Another router maintenance operation is in progress. Try again when it finishes.');
        }
        try {
            saveWindowsUpdateSettings(argument, selected, registerWindowsUpdateSchedule);
            console.log('Windows update settings saved.');
        } finally {
            fs.rmdirSync(lock);
        }
    } else if (process.platform === 'win32' && action === 'support-send') {
        console.log(await sendWindowsSupportLogsThroughService(installDir, argument));
    } else if (action === 'run-update') {
        await runUpdate(Number(argument), selected, previous, {
            stop: stopRouterServices,
            healthy,
            startRouter: () => serviceAction(routerService, true),
            startChecker: () => serviceAction(healthService, true),
        }, recovery === 'no-rollback');
    } else if (isTrayConfigAction(action)) {
        console.log(await editAsServiceUser(action, argument));
    } else if (action === 'save-and-test-modality' && argument && selected) {
        console.log(await manage('save-modalities', argument, selected));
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
