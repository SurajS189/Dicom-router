import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runApproved, ApprovedAction } from './remote-commands';

test('an action not on the approved list is rejected, not run', async() => {
    let ran = false;
    const handlers = { 'restart-service': async() => { ran = true; return 'restarted'; } } as Partial<Record<ApprovedAction, () => Promise<string>>>;
    const result = await runApproved({ id: 'c1', action: 'delete-studies' }, handlers);
    assert.equal(result.ok, false);
    assert.match(result.message, /not approved/);
    assert.equal(ran, false);
});

test('an approved action runs its handler and reports the result', async() => {
    const handlers = { 'restart-service': async() => 'restarted IXCRouter' } as Partial<Record<ApprovedAction, () => Promise<string>>>;
    const result = await runApproved({ id: 'c2', action: 'restart-service' }, handlers);
    assert.deepEqual(result, { id: 'c2', ok: true, message: 'restarted IXCRouter' });
});

test('an approved action with no handler on this build is reported, not silently ignored', async() => {
    const result = await runApproved({ id: 'c3', action: 'refetch-config' }, {});
    assert.equal(result.ok, false);
    assert.match(result.message, /not available/);
});
