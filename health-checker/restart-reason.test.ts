import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { restartReasonFor, recordLastStop, takeLastStop } from './restart-reason';

test('restart reason names the failed check', () => {
    assert.equal(restartReasonFor(3), 'health check failed 3 times, restarted');
});

test('a recorded restart is read once and then cleared', () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'hc-')), 'last-stop.json');
    recordLastStop(file, restartReasonFor(3), new Date('2026-10-26T10:00:00Z'));
    const first = takeLastStop(file);
    assert.equal(first?.reason, 'health check failed 3 times, restarted');
    assert.equal(first?.at, '2026-10-26T10:00:00.000Z');
    assert.equal(takeLastStop(file), null);
});

test('a truncated last-stop file is deleted and does not throw', () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'hc-')), 'last-stop.json');
    fs.writeFileSync(file, '{"reason": "health');
    assert.equal(takeLastStop(file), null);
    assert.equal(fs.existsSync(file), false);
});
