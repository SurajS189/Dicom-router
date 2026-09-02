/**
 * @file startup-report.ts
 * @description Boot checklist printed to the console.
 *
 * A packaged build logs to file only, so without this the terminal goes quiet after
 * the config prompt and an operator at a client site cannot tell a healthy router
 * from a wedged one. Each line states what was actually verified, not merely what was
 * attempted — a failed Orthanc or a bad credential should not look like a success.
 *
 * Every line is also written to the log file, so the same evidence survives in
 * support tickets after the terminal has gone.
 */

import loggerService from './logger';

export type CheckState = 'ok' | 'fail' | 'skip';

const MARK: Record<CheckState, string> = {
    ok: '✓',
    fail: '✗',
    skip: '–',
};

const LABEL_WIDTH = 20;

let failures = 0;

/** Print one finished check. `skip` is for something deliberately not configured. */
export function report(state: CheckState, label: string, detail: string): void {
    if (state === 'fail') failures += 1;
    const line = `  ${MARK[state]} ${label.padEnd(LABEL_WIDTH)} ${detail}`;
    loggerService.startup(line);
}

/**
 * Run one check and report it. A throwing probe is a failed check, never a failed
 * boot: the router still starts, because a site whose PACS is down should come up and
 * keep retrying rather than refuse to run.
 */
export async function check(label: string, detail: string, probe: () => Promise<boolean>): Promise<boolean> {
    try {
        const passed = await probe();
        report(passed ? 'ok' : 'fail', label, passed ? detail : `${detail} — check failed`);
        return passed;
    } catch (error) {
        report('fail', label, `${detail} — ${(error as Error)?.message ?? 'unreachable'}`);
        return false;
    }
}

export function beginReport(): void {
    failures = 0;
    loggerService.startup('');
    loggerService.startup('  Spark Router starting');
    loggerService.startup('');
}

/** Closing summary. Names the failure count so a problem is impossible to scroll past. */
export function endReport(logFile: string | undefined): void {
    loggerService.startup('');

    if (failures === 0) {
        loggerService.startup('  Router is up. All checks passed.');
    } else {
        loggerService.startup(`  Router is up with ${failures} problem${failures === 1 ? '' : 's'} above.`);
    }

    if (logFile) {
        loggerService.startup(`  Detailed activity goes to ${logFile}, not this terminal.`);
    }

    loggerService.startup('');
}
