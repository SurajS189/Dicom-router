/**
 * @file secret-store.ts
 * @description Keeps secrets out of config.json in plain text (VAPT Nov-26 R-09, R1-5800).
 *
 * On Windows a secret is protected with DPAPI (current-user scope) and config.json keeps
 * only `dpapi:<hex>`. The blob can only be decrypted by the same Windows account on the
 * same machine, so a copy of the file (backup, other local user, malware running as another
 * user) yields nothing usable.
 *
 * Operators keep editing config.json the way they always did: type the plain value, start
 * the router, and it is replaced with a protected value on that start. Nothing else changes.
 *
 * DPAPI is reached through the PowerShell that ships with Windows, so no native module is
 * added to the pkg bundle. The secret goes over stdin, never on a command line.
 *
 * Runs inside loadConfigFile(), before the logger exists, so it reports through console.
 */

import { execFileSync } from 'child_process';
import fs from 'fs';

export const PROTECTED_PREFIX = 'dpapi:';

/** Config keys that hold credentials. */
export const SECRET_CONFIG_KEYS = ['SERVER_API_USERNAME', 'SERVER_API_PASSWORD', 'LABMAT_API_KEY', 'RADIO_DB_PASSWORD'] as const;

const POWERSHELL_TIMEOUT_MS = 15000;
const HEX_BLOB = /^[0-9a-fA-F]+$/;

const PROTECT_SCRIPT = '[Console]::InputEncoding=[Text.Encoding]::UTF8;$s=[Console]::In.ReadLine();ConvertTo-SecureString $s -AsPlainText -Force|ConvertFrom-SecureString';
const UNPROTECT_SCRIPT =
    '[Console]::OutputEncoding=[Text.Encoding]::UTF8;$h=[Console]::In.ReadLine();$s=ConvertTo-SecureString $h;[Console]::Out.Write([Net.NetworkCredential]::new("",$s).Password)';

/** Runs PowerShell with `input` on stdin and returns stdout. Swappable so the logic is testable off Windows. */
// eslint-disable-next-line no-unused-vars
export type PowerShellRunner = (script: string, input: string) => string;

const defaultRunner: PowerShellRunner = (script, input) =>
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], {
        input,
        encoding: 'utf8',
        windowsHide: true,
        timeout: POWERSHELL_TIMEOUT_MS,
        stdio: ['pipe', 'pipe', 'pipe'],
    });

export function isProtected(value: unknown): value is string {
    return typeof value === 'string' && value.startsWith(PROTECTED_PREFIX);
}

export function protectionSupported(platform: string = process.platform): boolean {
    return platform === 'win32';
}

export function protectSecret(plain: string, run: PowerShellRunner = defaultRunner): string {
    const blob = run(PROTECT_SCRIPT, `${plain}\n`).trim();
    if (!HEX_BLOB.test(blob)) {
        throw new Error('DPAPI returned an unexpected value');
    }
    return `${PROTECTED_PREFIX}${blob}`;
}

export function unprotectSecret(stored: string, run: PowerShellRunner = defaultRunner): string {
    const blob = stored.slice(PROTECTED_PREFIX.length);
    if (!HEX_BLOB.test(blob)) {
        throw new Error('stored value is not a valid protected secret');
    }
    return run(UNPROTECT_SCRIPT, `${blob}\n`);
}

type ConfigRecord = Record<string, unknown>;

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
export function resolveConfigSecrets<T extends ConfigRecord>(configFile: string, config: T, run: PowerShellRunner = defaultRunner, platform: string = process.platform): T {
    const resolved: ConfigRecord = { ...config };
    const onDisk: ConfigRecord = { ...config };
    let needsRewrite = false;

    for (const key of SECRET_CONFIG_KEYS) {
        const value = config[key];
        if (typeof value !== 'string' || value === '') continue;

        if (isProtected(value)) {
            try {
                resolved[key] = unprotectSecret(value, run);
            } catch (error) {
                // Typically the file was copied from another Windows account or machine.
                console.error(`[secret-store] ${key} cannot be decrypted by this Windows account (${(error as Error).message}). Enter the value again in config.json.`);
                resolved[key] = '';
            }
            continue;
        }

        if (!protectionSupported(platform)) continue;

        try {
            onDisk[key] = protectSecret(value, run);
            needsRewrite = true;
        } catch (error) {
            // Keep the router working; the secret stays as it was and is retried on the next start.
            console.warn(`[secret-store] ${key} could not be protected, left unchanged: ${(error as Error).message}`);
        }
    }

    if (needsRewrite) {
        try {
            writeConfigAtomically(configFile, onDisk);
            console.info('[secret-store] Secrets in config.json are now protected with Windows DPAPI.');
        } catch (error) {
            console.warn(`[secret-store] Could not rewrite ${configFile}: ${(error as Error).message}`);
        }
    }

    if (!protectionSupported(platform)) {
        const hasPlain = SECRET_CONFIG_KEYS.some((key) => typeof config[key] === 'string' && config[key] !== '');
        if (hasPlain) {
            console.warn('[secret-store] Secret protection is only available on Windows; config.json keeps these values as plain text. Restrict who can read it.');
        }
    }

    return resolved as T;
}
