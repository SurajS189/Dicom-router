import assert from 'node:assert/strict';
import { test } from 'node:test';
import { maskPhi } from './phi-mask';

test('maskPhi returns a stable tag that does not contain the identifier', () => {
    const tag = maskPhi('PAT-12345');
    assert.equal(tag, maskPhi('PAT-12345'));
    assert.equal(tag.length, 8);
    assert.ok(!tag.includes('12345'));
});

test('maskPhi marks missing values', () => {
    assert.equal(maskPhi(undefined), 'none');
    assert.equal(maskPhi(''), 'none');
});
