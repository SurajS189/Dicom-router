import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isNewerRelease, parseWindowsRelease } from './windows-release';

const sha512 = Buffer.alloc(64, 1).toString('base64');
const feed = (filename: string, version = '1.0.1-alpha.4') => `version: ${version}\npath: ${filename}\nsha512: ${sha512}\n`;

test('Windows YAML accepts a same-directory EXE and canonical SHA-512 checksum', () => {
    const filename = 'SparkRouterSetup-win-x64-v1.0.1-alpha.4.exe';
    assert.deepEqual(parseWindowsRelease(feed(filename)), {
        version: '1.0.1-alpha.4',
        url: `https://api.my-spark.ai/prd/builds/${filename}`,
        sha512,
    });
    assert.throws(() => parseWindowsRelease(feed('../installer.exe')), /missing a valid/);
    assert.throws(() => parseWindowsRelease(feed('https://example.org/router.exe')), /missing a valid/);
    assert.throws(() => parseWindowsRelease(feed(filename).replace(sha512, 'invalid')), /checksum/);
    assert.throws(() => parseWindowsRelease(`${feed(filename)}path: other.exe\n`), /invalid/);
});

test('Windows auto-updates compare numeric prerelease components and never downgrade', () => {
    assert.equal(isNewerRelease('1.0.1-alpha.10', '1.0.1-alpha.4'), true);
    assert.equal(isNewerRelease('1.0.1', '1.0.1-alpha.4'), true);
    assert.equal(isNewerRelease('1.0.1-alpha.4', '1.0.1'), false);
    assert.equal(isNewerRelease('1.0.1-alpha.4', '1.0.16'), false);
    assert.equal(isNewerRelease('1.0.1-alpha.4', '1.0.1-alpha.4'), false);
});
