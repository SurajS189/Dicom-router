import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import CONSTANT from '../../router-manager/utilities/constant';
import { OperatorError } from './local-diagnostics';
import { runUpdate, updateAction } from './router-update';
import { healthService, routerService, serviceAction, stopRouterServices, waitForHealth } from './service-actions';
import { editAsServiceUser, editConfig, isConfigOperation, isTrayConfigAction } from './service-configuration';

const installDir = path.dirname(process.execPath);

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
            await stopRouterServices();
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
            await stopRouterServices();
            if (changed) await editAsServiceUser('restore');
            await serviceAction(routerService, true);
            if (changed && modalityChange) {
                await waitForHealth(await editAsServiceUser('current'));
                await waitForModalities();
            }
            await serviceAction(healthService, true);
            if (changed) await editAsServiceUser('finish');
        } catch {
            throw new Error('Service recovery failed. Contact support before retrying. Any previous configuration backup has been kept.');
        }
        const result = changed ? 'The new configuration failed startup. The previous configuration was restored.' : 'Router maintenance failed. The services were started again.';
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
        console.log(await updateAction(installDir, action, healthy));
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
