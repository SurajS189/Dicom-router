import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { resolveOrthancCredential } from './environment';
import type { CommandRunner } from './secret-store';

/** Fake macOS Keychain: `security -i` writes, `find-generic-password` reads, a missing item throws like the real CLI. */
function fakeKeychain(store: Map<string, string>): CommandRunner {
    return (_file, args, input) => {
        if (args[0] === '-i') {
            const m = /add-generic-password -U -a "([^"]+)" -s "[^"]+" -w "((?:\\.|[^"\\])*)"/.exec(input ?? '');
            if (!m) throw new Error('unparsed keychain command');
            store.set(m[1], m[2].replace(/\\(.)/g, '$1'));
            return '';
        }
        if (args[0] === 'find-generic-password') {
            const account = args[args.indexOf('-a') + 1];
            if (!store.has(account)) throw new Error('item not found');
            return `${store.get(account)}\n`;
        }
        throw new Error(`unexpected command ${args.join(' ')}`);
    };
}

// eslint-disable-next-line no-unused-vars
function withConfig(config: Record<string, unknown>, run: (file: string) => void) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orthanc-cred-'));
    const file = path.join(dir, 'config.json');
    fs.writeFileSync(file, JSON.stringify(config, null, 2));
    try {
        run(file);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

const readJson = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'));

test('protected Orthanc password whose Keychain item is missing is replaced and re-protected', () => {
    withConfig({ ORTHANC_API_USERNAME: 'ixc-router', ORTHANC_API_PASSWORD: 'keychain:ORTHANC_API_PASSWORD' }, (file) => {
        const store = new Map<string, string>();
        const result = resolveOrthancCredential(file, readJson(file), fakeKeychain(store), 'darwin');

        assert.ok(result.ORTHANC_API_PASSWORD, 'a usable password is returned, not empty');
        assert.equal(store.get('ORTHANC_API_PASSWORD'), result.ORTHANC_API_PASSWORD, 'the new password is stored in the Keychain');
        assert.equal(readJson(file).ORTHANC_API_PASSWORD, 'keychain:ORTHANC_API_PASSWORD', 'config.json keeps only the marker');
    });
});

test('readable protected Orthanc password is kept as-is', () => {
    withConfig({ ORTHANC_API_USERNAME: 'ixc-router', ORTHANC_API_PASSWORD: 'keychain:ORTHANC_API_PASSWORD' }, (file) => {
        const store = new Map([['ORTHANC_API_PASSWORD', 'existing-pass']]);
        const result = resolveOrthancCredential(file, readJson(file), fakeKeychain(store), 'darwin');
        assert.equal(result.ORTHANC_API_PASSWORD, 'existing-pass');
    });
});

test('plain Orthanc password is protected and kept, not regenerated', () => {
    withConfig({ ORTHANC_API_USERNAME: 'ixc-router', ORTHANC_API_PASSWORD: 'plain-pass' }, (file) => {
        const store = new Map<string, string>();
        const result = resolveOrthancCredential(file, readJson(file), fakeKeychain(store), 'darwin');
        assert.equal(result.ORTHANC_API_PASSWORD, 'plain-pass');
        assert.equal(store.get('ORTHANC_API_PASSWORD'), 'plain-pass');
    });
});

test('missing Orthanc password is generated once and protected', () => {
    withConfig({ ORTHANC_API_USERNAME: 'ixc-router' }, (file) => {
        const store = new Map<string, string>();
        const result = resolveOrthancCredential(file, readJson(file), fakeKeychain(store), 'darwin');
        assert.ok(result.ORTHANC_API_PASSWORD && result.ORTHANC_API_PASSWORD.length >= 24);
        assert.equal(store.get('ORTHANC_API_PASSWORD'), result.ORTHANC_API_PASSWORD);
    });
});
