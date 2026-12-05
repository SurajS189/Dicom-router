/**
 * @file secret-store.ts
 * @description Keeps secrets out of config.json in plain text (VAPT Nov-26 R-09, R1-5800).
 *
 * Covers the top-level credentials and every password-like field inside CONFIGURATION_SERVICE
 * (SOURCES and DESTINATIONS). On each start, plain values are protected and config.json is
 * rewritten with markers; protected values are decrypted in memory only.
 *
 *  - Windows: DPAPI (current-user scope). config.json keeps `dpapi:<hex>`.
 *  - macOS:   login Keychain, service `spark-router`. config.json keeps `keychain:<account>`.
 *
 * Operators keep editing config.json the way they always did: type the plain value and start
 * the router. Consumers still read plain values from ENVIRONMENT, so nothing else changes.
 *
 * Runs inside loadConfigFile(), before the logger exists, so it reports through console.
 */

import { execFileSync } from 'child_process';
import fs from 'fs';

export const DPAPI_PREFIX = 'dpapi:';
export const KEYCHAIN_PREFIX = 'keychain:';
const KEYCHAIN_SERVICE = 'spark-router';

/** Top-level config keys that hold credentials. */
export const SECRET_CONFIG_KEYS = ['SERVER_API_USERNAME', 'SERVER_API_PASSWORD', 'LABMAT_API_KEY', 'RADIO_DB_PASSWORD', 'ORTHANC_API_PASSWORD'] as const;
const REQUIRED_SECRET_CONFIG_KEYS = new Set(['SERVER_API_USERNAME', 'SERVER_API_PASSWORD', 'ORTHANC_API_USERNAME', 'ORTHANC_API_PASSWORD']);

/** Credential fields inside each SOURCES / DESTINATIONS entry (RIS SFTP, vendor APIs). */
const NESTED_SECRET_KEYS = ['PASSWORD', 'PASSPHRASE', 'TOKEN', 'STATIC_TOKEN'] as const;

const COMMAND_TIMEOUT_MS = 15000;
const HEX_BLOB = /^[0-9a-fA-F]+$/;

const DPAPI_PROTECT_SCRIPT = '[Console]::InputEncoding=[Text.Encoding]::UTF8;$s=[Console]::In.ReadLine();ConvertTo-SecureString $s -AsPlainText -Force|ConvertFrom-SecureString';
const DPAPI_UNPROTECT_SCRIPT =
    '[Console]::OutputEncoding=[Text.Encoding]::UTF8;$h=[Console]::In.ReadLine();$s=ConvertTo-SecureString $h;[Console]::Out.Write([Net.NetworkCredential]::new("",$s).Password)';

/**
 * Runs a command with `input` on stdin and returns stdout. Swappable so the logic is testable
 * on any OS. Secrets go over stdin, never on a command line (a command line is visible to `ps`).
 */
// eslint-disable-next-line no-unused-vars
export type CommandRunner = (file: string, args: string[], input?: string) => string;

const defaultRunner: CommandRunner = (file, args, input) =>
    execFileSync(file, args, {
        input,
        encoding: 'utf8',
        windowsHide: true,
        timeout: COMMAND_TIMEOUT_MS,
        stdio: ['pipe', 'pipe', 'pipe'],
    });

type ConfigRecord = Record<string, any>;

/** One credential location in the config: `holder[key]` is the value. `id` is stable across restarts. */
type Slot = { id: string; holder: ConfigRecord; key: string };

function slotsOf(config: ConfigRecord): Slot[] {
    const slots: Slot[] = SECRET_CONFIG_KEYS.map((key) => ({ id: key, holder: config, key }));
    const service = config.CONFIGURATION_SERVICE ?? {};
    for (const group of ['SOURCES', 'DESTINATIONS'] as const) {
        for (const entry of (service[group] ?? []) as ConfigRecord[]) {
            const name = entry.UNIQUE_SOURCE_ID ?? entry.DEST_ID ?? entry.TYPE;
            for (const key of NESTED_SECRET_KEYS) {
                if (key in entry) slots.push({ id: `${group}.${name}.${key}`, holder: entry, key });
            }
        }
    }
    return slots;
}

export function isProtected(value: unknown): value is string {
    return typeof value === 'string' && (value.startsWith(DPAPI_PREFIX) || value.startsWith(KEYCHAIN_PREFIX));
}

/** Which store protects secrets on this OS, or null when none is available. */
export function protectionBackend(platform: string = process.platform): 'dpapi' | 'keychain' | null {
    if (platform === 'win32') return 'dpapi';
    if (platform === 'darwin') return 'keychain';
    return null;
}

function dpapiProtect(plain: string, run: CommandRunner): string {
    const blob = run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', DPAPI_PROTECT_SCRIPT], `${plain}\n`).trim();
    if (!HEX_BLOB.test(blob)) throw new Error('DPAPI returned an unexpected value');
    const marker = `${DPAPI_PREFIX}${blob}`;
    // Read it back before reporting success, as the Keychain path does: a mangled value must not replace the plain secret.
    if (dpapiUnprotect(marker, run) !== plain) throw new Error('DPAPI round-trip mismatch');
    return marker;
}

function dpapiUnprotect(stored: string, run: CommandRunner): string {
    const blob = stored.slice(DPAPI_PREFIX.length);
    if (!HEX_BLOB.test(blob)) throw new Error('stored value is not a valid DPAPI secret');
    return run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', DPAPI_UNPROTECT_SCRIPT], `${blob}\n`);
}

function keychainRead(account: string, run: CommandRunner): string {
    return run('/usr/bin/security', ['find-generic-password', '-a', account, '-s', KEYCHAIN_SERVICE, '-w']).replace(/\r?\n$/, '');
}

function keychainWrite(account: string, plain: string, run: CommandRunner): void {
    // `security -i` reads the command from stdin, so the password is not in the process list.
    const quoted = plain.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    run('/usr/bin/security', ['-i'], `add-generic-password -U -a "${account}" -s "${KEYCHAIN_SERVICE}" -w "${quoted}"\n`);
}

/** Stores the secret in the Keychain and reads it back before reporting success. */
function keychainProtect(account: string, plain: string, run: CommandRunner): string {
    keychainWrite(account, plain, run);
    if (keychainRead(account, run) !== plain) throw new Error(`Keychain did not keep ${account}`);
    return `${KEYCHAIN_PREFIX}${account}`;
}

export function unprotectSecret(stored: string, run: CommandRunner = defaultRunner): string {
    if (stored.startsWith(DPAPI_PREFIX)) return dpapiUnprotect(stored, run);
    if (stored.startsWith(KEYCHAIN_PREFIX)) return keychainRead(stored.slice(KEYCHAIN_PREFIX.length), run);
    throw new Error('value is not a protected secret');
}

/** Resolve existing protected values without changing the config file or protecting plain values. */
export function resolveConfigSecretsReadOnly<T extends ConfigRecord>(config: T, run: CommandRunner = defaultRunner): T {
    const resolved: ConfigRecord = structuredClone(config);
    for (const slot of slotsOf(resolved)) {
        const value = slot.holder[slot.key];
        if (typeof value !== 'string' || !isProtected(value)) continue;
        try {
            slot.holder[slot.key] = unprotectSecret(value, run);
        } catch (error) {
            const detail = `[secret-store] ${slot.id} cannot be decrypted on this machine (${(error as Error).message}). Enter the value again in config.json.`;
            if (REQUIRED_SECRET_CONFIG_KEYS.has(slot.id)) throw new Error(detail);
            console.error(detail);
            slot.holder[slot.key] = '';
        }
    }
    return resolved as T;
}

/** Write through a temp file so a crash cannot leave a half-written config.json. */
function writeConfigAtomically(configFile: string, config: ConfigRecord): void {
    const tmp = `${configFile}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(config, null, 2)}\n`, { encoding: 'utf-8', mode: 0o600 });
    fs.renameSync(tmp, configFile);
}

/**
 * Protect any plain secret in config.json (rewriting the file) and return the config with
 * every secret decrypted for in-memory use. The decrypted values never go back to disk.
 */
export function resolveConfigSecrets<T extends ConfigRecord>(configFile: string, config: T, run: CommandRunner = defaultRunner, platform: string = process.platform): T {
    const backend = protectionBackend(platform);
    const resolved: ConfigRecord = structuredClone(config);
    const onDisk: ConfigRecord = structuredClone(config);
    const resolvedSlots = slotsOf(resolved);
    const diskSlots = slotsOf(onDisk);
    let needsRewrite = false;

    // Two entries with the same id would share one Keychain account and overwrite each other.
    const idCount = new Map<string, number>();
    for (const slot of resolvedSlots) idCount.set(slot.id, (idCount.get(slot.id) ?? 0) + 1);

    resolvedSlots.forEach((slot, i) => {
        const value = slot.holder[slot.key];
        if (typeof value !== 'string' || value === '') return;

        if (isProtected(value)) {
            try {
                slot.holder[slot.key] = unprotectSecret(value, run);
            } catch (error) {
                // Typically the file was copied from another account or machine.
                const detail = `[secret-store] ${slot.id} cannot be decrypted on this machine (${(error as Error).message}). Enter the value again in config.json.`;
                if (REQUIRED_SECRET_CONFIG_KEYS.has(slot.id)) throw new Error(detail);
                console.error(detail);
                slot.holder[slot.key] = '';
            }
            return;
        }

        if (!backend) return;

        if (backend === 'keychain' && (idCount.get(slot.id) ?? 0) > 1) {
            console.warn(`[secret-store] ${slot.id} is shared by several entries; give each a unique UNIQUE_SOURCE_ID. Left unchanged.`);
            return;
        }

        try {
            const marker = backend === 'dpapi' ? dpapiProtect(value, run) : keychainProtect(slot.id, value, run);
            diskSlots[i].holder[diskSlots[i].key] = marker;
            needsRewrite = true;
        } catch (error) {
            // Keep the router working; the secret stays plain and is retried on the next start.
            console.warn(`[secret-store] ${slot.id} could not be protected, left unchanged: ${(error as Error).message}`);
        }
    });

    if (needsRewrite) {
        try {
            writeConfigAtomically(configFile, onDisk);
            console.info(`[secret-store] Secrets in config.json are now protected (${backend === 'dpapi' ? 'Windows DPAPI' : 'macOS Keychain'}).`);
        } catch (error) {
            console.warn(`[secret-store] Could not rewrite ${configFile}: ${(error as Error).message}`);
        }
    }

    if (!backend && slotsOf(config).some(({ holder, key }) => typeof holder[key] === 'string' && holder[key] !== '' && !isProtected(holder[key]))) {
        console.warn('[secret-store] Secret protection is not available on this OS; config.json keeps these values as plain text. Restrict who can read it.');
    }

    return resolved as T;
}
