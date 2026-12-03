/**
 * Self-check for secret-store.ts (R1-5800). Run: npx tsx router-manager/configuration-manager/dev/secret-store-check.ts
 * Uses fake DPAPI and Keychain runners, so it runs on any OS and never touches the real Keychain.
 */
import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { CommandRunner, resolveConfigSecrets } from '../secret-store';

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
        // 1. macOS: plain values are moved to the Keychain, config.json keeps markers, memory keeps plain values.
        const file = path.join(dir, 'config.json');
        fs.writeFileSync(file, JSON.stringify(sampleConfig(), null, 2));
        const keychain = new Map<string, string>();
        const resolved = resolveConfigSecrets(file, JSON.parse(fs.readFileSync(file, 'utf8')), fakeRunner(keychain), 'darwin');
        assert.strictEqual(resolved.SERVER_API_PASSWORD, 'p@ss "quoted" \\slash');
        assert.strictEqual(resolved.CONFIGURATION_SERVICE.DESTINATIONS[0].PASSWORD, 'sftp-pw');
        assert.strictEqual(resolved.CONFIGURATION_SERVICE.SOURCES[0].PASSWORD, 'vendor-pw');
        const onDisk = JSON.parse(fs.readFileSync(file, 'utf8'));
        assert.strictEqual(onDisk.SERVER_API_PASSWORD, 'keychain:SERVER_API_PASSWORD');
        assert.strictEqual(onDisk.CONFIGURATION_SERVICE.DESTINATIONS[0].PASSWORD, 'keychain:DESTINATIONS.RIS-REPORT.PASSWORD');
        assert.strictEqual(onDisk.SERVER_API_USERNAME, 'keychain:SERVER_API_USERNAME');
        assert.strictEqual(onDisk.CONFIGURATION_SERVICE.SOURCES[0].STATIC_TOKEN, '', 'empty values are left alone');
        assert.ok(!fs.readFileSync(file, 'utf8').includes('sftp-pw'), 'no plain secret left on disk');

        // 2. Second start: markers are read back from the Keychain, file is not rewritten.
        const before = fs.readFileSync(file, 'utf8');
        const second = resolveConfigSecrets(file, JSON.parse(before), fakeRunner(keychain), 'darwin');
        assert.strictEqual(second.CONFIGURATION_SERVICE.DESTINATIONS[0].PASSWORD, 'sftp-pw');
        assert.strictEqual(fs.readFileSync(file, 'utf8'), before, 'file unchanged on second start');

        // 3. Keychain that silently drops writes: the secret stays plain, no marker is written.
        const file2 = path.join(dir, 'config2.json');
        fs.writeFileSync(file2, JSON.stringify(sampleConfig(), null, 2));
        const dropped = resolveConfigSecrets(file2, JSON.parse(fs.readFileSync(file2, 'utf8')), fakeRunner(new Map(), { keychainDropsWrites: true }), 'darwin');
        assert.strictEqual(dropped.SERVER_API_PASSWORD, 'p@ss "quoted" \\slash');
        assert.strictEqual(JSON.parse(fs.readFileSync(file2, 'utf8')).SERVER_API_PASSWORD, 'p@ss "quoted" \\slash', 'plain value kept when Keychain write is not verified');

        // 4. Windows: DPAPI round trip through the same code path.
        const file3 = path.join(dir, 'config3.json');
        fs.writeFileSync(file3, JSON.stringify(sampleConfig(), null, 2));
        const win = resolveConfigSecrets(file3, JSON.parse(fs.readFileSync(file3, 'utf8')), fakeRunner(new Map()), 'win32');
        assert.strictEqual(win.CONFIGURATION_SERVICE.DESTINATIONS[0].PASSWORD, 'sftp-pw');
        assert.match(JSON.parse(fs.readFileSync(file3, 'utf8')).CONFIGURATION_SERVICE.DESTINATIONS[0].PASSWORD, /^dpapi:[0-9a-f]+$/);

        // 5. Two entries with the same id (no UNIQUE_SOURCE_ID) must not share one Keychain account: both stay plain.
        const file4 = path.join(dir, 'config4.json');
        const dup = { CONFIGURATION_SERVICE: { SOURCES: [{ TYPE: 'VENDOR_API', PASSWORD: 'a-pw' }, { TYPE: 'VENDOR_API', PASSWORD: 'b-pw' }] } };
        fs.writeFileSync(file4, JSON.stringify(dup, null, 2));
        const kc4 = new Map<string, string>();
        const dupResolved = resolveConfigSecrets(file4, JSON.parse(fs.readFileSync(file4, 'utf8')), fakeRunner(kc4), 'darwin');
        assert.strictEqual(dupResolved.CONFIGURATION_SERVICE.SOURCES[0].PASSWORD, 'a-pw');
        assert.strictEqual(dupResolved.CONFIGURATION_SERVICE.SOURCES[1].PASSWORD, 'b-pw');
        assert.strictEqual(kc4.size, 0, 'duplicate ids are not written to the Keychain');

        console.log('secret-store checks passed');
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

main();
