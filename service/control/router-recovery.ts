export interface RecoveryActions {
    changed: boolean;
    stopServices: () => Promise<void>;
    stopOrthanc: () => void;
    restore: () => Promise<void>;
    startRouter: () => Promise<void>;
    verify: () => Promise<void>;
    startChecker: () => Promise<void>;
    finish: () => Promise<void>;
    reportStopFailure: () => void;
}

export async function recoverAfterMaintenanceFailure(actions: RecoveryActions): Promise<void> {
    if (actions.changed) {
        await actions.stopServices();
        try {
            actions.stopOrthanc();
        } catch {
            // Restore the previous configuration even if the detached process cannot be stopped.
            actions.reportStopFailure();
        }
        await actions.restore();
    }
    await actions.startRouter();
    try {
        if (actions.changed) await actions.verify();
    } finally {
        await actions.startChecker();
    }
    if (actions.changed) await actions.finish();
}
