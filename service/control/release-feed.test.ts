import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isNewerRelease, parseMacRelease, parsePackageInfo, parsePackageSignerSha256, parseWindowsRelease } from './release-feed';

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

test('macOS YAML accepts only a same-directory PKG beside the mac feed', () => {
    const filename = 'SparkRouterSetup-mac-v1.0.3.pkg';
    assert.deepEqual(parseMacRelease(feed(filename, '1.0.3')), {
        version: '1.0.3',
        url: `https://api.my-spark.ai/prd/builds/${filename}`,
        sha512,
    });
    assert.throws(() => parseMacRelease(feed('SparkRouterSetup.exe')), /missing a valid/);
    assert.throws(() => parseMacRelease(feed('../SparkRouterSetup.pkg')), /missing a valid/);
    assert.throws(() => parseWindowsRelease(feed(filename)), /missing a valid/);
});

test('macOS package verification reads the leaf signer fingerprint and component metadata', () => {
    const leaf = 'AB CD EF 01 23 45 67 89 AB CD EF 01 23 45 67 89\n           AB CD EF 01 23 45 67 89 AB CD EF 01 23 45 67 89';
    const output = `Package "router.pkg":
   Status: signed by a developer certificate issued by Apple for distribution
   Certificate Chain:
    1. Developer ID Installer: Example (TEAMID1234)
       SHA256 Fingerprint:
           ${leaf}
       ------------------------------------------------------------------------
    2. Developer ID Certification Authority
       SHA256 Fingerprint:
           ${'00 '.repeat(32).trim()}
`;
    assert.equal(parsePackageSignerSha256(output), 'ABCDEF0123456789'.repeat(4));
    assert.equal(parsePackageSignerSha256('Status: no signature'), undefined);
    assert.deepEqual(parsePackageInfo('<?xml version="1.0"?>\n<pkg-info format-version="2" identifier="com.innovxcare.sparkrouter" version="1.0.3" install-location="/">'), {
        identifier: 'com.innovxcare.sparkrouter',
        version: '1.0.3',
    });
    assert.deepEqual(parsePackageInfo('<pkg-info format-version="2">'), { identifier: undefined, version: undefined });
});
