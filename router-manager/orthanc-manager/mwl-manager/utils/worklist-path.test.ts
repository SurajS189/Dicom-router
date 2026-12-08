import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'path';
import { assertSafeWorklistId, resolveInsideFolder } from './worklist-path.util';

test('accepts real id formats (letters, digits, hyphen, dot)', () => {
    for (const id of ['LSHHI0001', 'E50458-26-09-09-1', 'VSC104285-26-09-09-1', 'order.42_a']) {
        assert.doesNotThrow(() => assertSafeWorklistId(id));
    }
});

test('refuses traversal, separators, empty and oversized ids', () => {
    for (const id of ['..', '../x', '..\\x', 'a/b', 'a\\b', 'a..b', '', ' ', '.hidden', 'x'.repeat(200)]) {
        assert.throws(() => assertSafeWorklistId(id), `should refuse ${JSON.stringify(id)}`);
    }
});

test('resolveInsideFolder keeps the file directly inside the folder', () => {
    const folder = path.resolve('/tmp/wl-folder');
    assert.equal(resolveInsideFolder(folder, 'a_1.txt'), path.join(folder, 'a_1.txt'));
    assert.throws(() => resolveInsideFolder(folder, '../escape.txt'));
    assert.throws(() => resolveInsideFolder(folder, 'sub/x.txt'));
});
