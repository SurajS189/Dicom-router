/**
 * Self-check for secret-store.ts (R1-5800). Run: npx tsx router-manager/configuration-manager/dev/secret-store-check.ts
 * Uses fake DPAPI and Keychain runners, so it runs on any OS and never touches the real Keychain.
 */
import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { CommandRunner, resolveConfigSecrets, secretStoreNotices } from '../secret-store';

function fakeRunner(keychain: Map<string, string>, opts: { keychainDropsWrites?: boolean } = {}): CommandRunner {
    return (file, args, input = '') => {
        if (file === 'powershell.exe') {
            // DPAPI stand-in: hex of the UTF-8 bytes. The script text says which direction is asked for.
            const script = args[args.length - 1];
            if (script.includes('NetworkCredential')) return Buffer.from(input.trim(), 'hex').toString('utf8');
            return `${Buffer.from(input.replace(/\n$/, ''), 'utf8').toString('hex')}\n`;
        }
        if (args[0] === '-i') {
            const match = /-a "([^"]+)" -s "[^"]+" -w "((?:[^"\\]|\\.)*)"/.exec(input);
            assert.ok(match, `unparsed keychain command: ${input}`);
            if (!opts.keychainDropsWrites) keychain.set(match[1], match[2].replace(/\\(.)/g, '$1'));
            return '';
        }
        if (args[0] === 'find-generic-password') {
            const account = args[args.indexOf('-a') + 1];
            const value = keychain.get(account);
            if (value === undefined) throw new Error('item not found');
            return `${value}\n`;
        }
        throw new Error(`unexpected command ${file} ${args.join(' ')}`);
    };
}

function sampleConfig(): Record<string, any> {
    return {
        SERVER_API_USERNAME: 'api-user',
        SERVER_API_PASSWORD: 'p@ss "quoted" \\slash',
        CONFIGURATION_SERVICE: {
            SOURCES: [{ UNIQUE_SOURCE_ID: 'ITDOSE', TYPE: 'VENDOR_API', PASSWORD: 'vendor-pw', STATIC_TOKEN: '' }],
            DESTINATIONS: [{ DEST_ID: 'RIS-REPORT', TYPE: 'RIS_SFTP', HOST: '192.168.1.22', USERNAME: 'risupload', PASSWORD: 'sftp-pw' }],
        },
    };
}

function main(): void {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'secret-store-check-'));
    try {
        // 1. macOS: the router runs as a launchd daemon, which cannot use the login Keychain (R1-5800).
        //    Values stay plain, nothing touches the Keychain, config.json becomes owner-only and a notice is recorded.
        const file = path.join(dir, 'config.json');
        fs.writeFileSync(file, JSON.stringify(sampleConfig(), null, 2), { mode: 0o644 });
        const keychain = new Map<string, string>();
        secretStoreNotices.length = 0;
        const resolved = resolveConfigSecrets(file, JSON.parse(fs.readFileSync(file, 'utf8')), fakeRunner(keychain), 'darwin');
        assert.strictEqual(resolved.SERVER_API_PASSWORD, 'p@ss "quoted" \\slash');
        assert.strictEqual(resolved.CONFIGURATION_SERVICE.DESTINATIONS[0].PASSWORD, 'sftp-pw');
        assert.strictEqual(keychain.size, 0, 'macOS never writes to the Keychain');
        assert.strictEqual(JSON.parse(fs.readFileSync(file, 'utf8')).SERVER_API_PASSWORD, 'p@ss "quoted" \\slash', 'value left plain on macOS');
        assert.strictEqual(fs.statSync(file).mode & 0o777, 0o600, 'config.json with plain secrets is owner-only');
        assert.ok(secretStoreNotices.some((n) => /plain text/.test(n)), 'plain-text notice recorded for the router log');

        // 2. macOS: a keychain marker written by an older build is still read back, and the file is not rewritten.
        const file2 = path.join(dir, 'config2.json');
        const legacy = { SERVER_API_USERNAME: 'api-user', SERVER_API_PASSWORD: 'keychain:SERVER_API_PASSWORD' };
        fs.writeFileSync(file2, JSON.stringify(legacy, null, 2));
        const before = fs.readFileSync(file2, 'utf8');
        const kc2 = new Map([['SERVER_API_PASSWORD', 'from-keychain']]);
        const second = resolveConfigSecrets(file2, JSON.parse(before), fakeRunner(kc2), 'darwin');
        assert.strictEqual(second.SERVER_API_PASSWORD, 'from-keychain');
        assert.strictEqual(fs.readFileSync(file2, 'utf8'), before, 'file unchanged when the marker resolves');

        // 3. macOS: an unreadable optional marker is blanked and the reason is recorded for the router log.
        const file3m = path.join(dir, 'config3m.json');
        fs.writeFileSync(file3m, JSON.stringify({ SERVER_API_USERNAME: 'u', SERVER_API_PASSWORD: 'p', LABMAT_API_KEY: 'keychain:LABMAT_API_KEY' }, null, 2));
        secretStoreNotices.length = 0;
        const blank = resolveConfigSecrets(file3m, JSON.parse(fs.readFileSync(file3m, 'utf8')), fakeRunner(new Map()), 'darwin');
        assert.strictEqual(blank.LABMAT_API_KEY, '');
        assert.ok(secretStoreNotices.some((n) => n.includes('LABMAT_API_KEY') && n.includes('cannot be decrypted')), 'decrypt failure recorded for the router log');

        // 4. Windows: DPAPI round trip through the same code path.
        const file3 = path.join(dir, 'config3.json');
        fs.writeFileSync(file3, JSON.stringify(sampleConfig(), null, 2));
        const win = resolveConfigSecrets(file3, JSON.parse(fs.readFileSync(file3, 'utf8')), fakeRunner(new Map()), 'win32');
        assert.strictEqual(win.CONFIGURATION_SERVICE.DESTINATIONS[0].PASSWORD, 'sftp-pw');
        assert.match(JSON.parse(fs.readFileSync(file3, 'utf8')).CONFIGURATION_SERVICE.DESTINATIONS[0].PASSWORD, /^dpapi:[0-9a-f]+$/);

        console.log('secret-store checks passed');
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

main();
