import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { markData, markFail, markOk, resetStatus, snapshot } from './heartbeat-status';

beforeEach(() => resetStatus());

test('reports lastData only after an order is stored', () => {
    markOk('orthanc', 1_000);
    assert.equal(snapshot(1_000).some((s) => s.serviceName === 'lastData'), false);

    markData(5_000);
    const last = snapshot(5_000).find((s) => s.serviceName === 'lastData');
    assert.equal(last?.lastUptime, new Date(5_000).toISOString());
    assert.equal(last?.status, 'up');
});

test('never sends an empty message, because the cloud validator rejects one', () => {
    markOk('router', 0);
    markFail('orthanc', new Error('connection refused'), 0);
    const body = snapshot(0);
    assert.equal(body.find((s) => s.serviceName === 'router')?.message, undefined);
    assert.equal(body.find((s) => s.serviceName === 'orthanc')?.message, 'connection refused');
    for (const s of body) {
        assert.notEqual(s.message, '');
    }
});

test('a service that never reported OK is absent, not down', () => {
    markData(0);
    assert.deepEqual(snapshot(0).map((s) => s.serviceName), ['lastData']);
});

test('marks a service down after 10 minutes without an OK', () => {
    markOk('labmat', 0);
    assert.equal(snapshot(9 * 60 * 1000).find((s) => s.serviceName === 'labmat')?.status, 'up');
    assert.equal(snapshot(11 * 60 * 1000).find((s) => s.serviceName === 'labmat')?.status, 'down');
});
