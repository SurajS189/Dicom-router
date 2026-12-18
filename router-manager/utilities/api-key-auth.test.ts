import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import { apiKeyAuth } from './api-key-auth';

const sha256 = (value: string) => crypto.createHash('sha256').update(value).digest('hex');

/** Runs the middleware and returns the status it answered with (200 when it called next()). */
function statusFor(expected: Array<string | undefined>, presentedKey: string | undefined): number {
    let status = 200;
    const req = { header: (name: string) => (name === 'x-api-key' ? presentedKey : undefined) } as any;
    const res = {
        status: (code: number) => {
            status = code;
            return res;
        },
        json: () => res,
    } as any;
    apiKeyAuth(() => expected)(req, res, () => {
        status = 200;
    });
    return status;
}

const currentKey = `current-key-${crypto.randomBytes(16).toString('base64url')}`;
const previousKey = `previous-key-${crypto.randomBytes(16).toString('base64url')}`;
const otherKey = 'other-site-key';

test('accepts the current key', () => {
    assert.equal(statusFor([sha256(currentKey), undefined], currentKey), 200);
});

test('accepts the previous key while it is still configured', () => {
    assert.equal(statusFor([sha256(currentKey), sha256(previousKey)], previousKey), 200);
});

test('refuses a key that matches neither hash', () => {
    assert.equal(statusFor([sha256(currentKey), sha256(previousKey)], otherKey), 401);
});

test('refuses every request while no hash is provisioned (fail closed, R1-5812)', () => {
    assert.equal(statusFor([undefined, undefined], currentKey), 401);
    assert.equal(statusFor(['', ''], undefined), 401);
});

test('refuses a configured hash that is not 64 lowercase hex', () => {
    assert.equal(statusFor([sha256(currentKey).toUpperCase()], currentKey), 401);
});

test('refuses a request with no key', () => {
    assert.equal(statusFor([sha256(currentKey)], undefined), 401);
});
