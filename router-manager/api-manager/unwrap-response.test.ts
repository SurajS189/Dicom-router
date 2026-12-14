import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unwrapResponseBody } from './unwrap-response';

test('unwraps a {data: X} envelope exactly once', () => {
    assert.deepEqual(unwrapResponseBody({ data: { study: { id: 's1' } } }), { study: { id: 's1' } });
});

test('returns a bare object unchanged (no second unwrap)', () => {
    assert.deepEqual(unwrapResponseBody({ study: { id: 's1' } }), { study: { id: 's1' } });
});

test('worklist list: enveloped and plain-list shapes give the same list', () => {
    const list = [{ id: 'a' }, { id: 'b' }];
    assert.deepEqual(unwrapResponseBody({ data: list }), list);
    assert.deepEqual(unwrapResponseBody(list), list);
});

test('empty and missing bodies do not throw', () => {
    assert.equal(unwrapResponseBody(undefined), undefined);
    assert.equal(unwrapResponseBody(null), null);
});
