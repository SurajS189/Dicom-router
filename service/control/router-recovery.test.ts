import assert from 'node:assert/strict';
import { test } from 'node:test';
import { recoverAfterMaintenanceFailure } from './router-recovery';

test('recovery restores the previous configuration and restarts services when Orthanc stop fails', async() => {
    const calls: string[] = [];
    await recoverAfterMaintenanceFailure({
        changed: true,
        stopServices: async() => { calls.push('stop services'); },
        stopOrthanc: () => { calls.push('stop Orthanc'); throw new Error('simulated stop failure'); },
        restore: async() => { calls.push('restore'); },
        startRouter: async() => { calls.push('start router'); },
        verify: async() => { calls.push('verify'); },
        startChecker: async() => { calls.push('start checker'); },
        finish: async() => { calls.push('finish'); },
        reportStopFailure: () => { calls.push('report stop failure'); },
    });
    assert.deepEqual(calls, [
        'stop services', 'stop Orthanc', 'report stop failure', 'restore',
        'start router', 'verify', 'start checker', 'finish',
    ]);
});

test('recovery starts the checker when restored configuration verification fails', async() => {
    const calls: string[] = [];
    await assert.rejects(recoverAfterMaintenanceFailure({
        changed: true,
        stopServices: async() => {},
        stopOrthanc: () => {},
        restore: async() => {},
        startRouter: async() => {},
        verify: async() => { throw new Error('verification failed'); },
        startChecker: async() => { calls.push('start checker'); },
        finish: async() => { calls.push('finish'); },
        reportStopFailure: () => {},
    }), /verification failed/);
    assert.deepEqual(calls, ['start checker']);
});
