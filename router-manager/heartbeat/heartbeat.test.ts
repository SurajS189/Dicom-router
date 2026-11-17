import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startHeartbeat } from './heartbeat';
import { markFail, markOk, snapshot } from './heartbeat-status';

test('sends one heartbeat per interval with every service status', async() => {
    const sent: any[] = [];
    const fakeSend = async(body: any) => { sent.push(body); return { commands: [] }; };
    const hb = startHeartbeat(() => [{ serviceName: 'router', status: 'up' }], 10, fakeSend);
    await new Promise((r) => setTimeout(r, 35));
    hb.stop();
    assert.ok(sent.length >= 2);
    assert.equal(sent[0][0].serviceName, 'router');
});

test('a failed send is retried on the next tick and does not throw', async() => {
    let calls = 0;
    const flaky = async() => { calls++; if (calls === 1) throw new Error('offline'); return { commands: [] }; };
    const hb = startHeartbeat(() => [{ serviceName: 'router', status: 'up' }], 10, flaky);
    await new Promise((r) => setTimeout(r, 35));
    hb.stop();
    assert.ok(calls >= 2);
});

test('a service is up after a success and down only after the degrade window with no success', () => {
    const t0 = Date.now();
    markOk('radio', t0);
    markFail('radio', new Error('blip'));
    assert.equal(snapshot(t0 + 60_000).find((s) => s.serviceName === 'radio')?.status, 'up');
    assert.equal(snapshot(t0 + 11 * 60_000).find((s) => s.serviceName === 'radio')?.status, 'down');
});
