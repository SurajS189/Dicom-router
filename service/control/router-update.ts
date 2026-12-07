import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { OperatorError } from './local-diagnostics';
import { windowsServiceConfig } from './service-actions';
import { FeedRelease, isNewerRelease, isReleaseVersion, macFeed, macPackageIdentifier, parseMacRelease, parsePackageInfo, parsePackageSignerSha256, parseWindowsRelease, windowsFeed } from './release-feed';

const execute = promisify(execFile);
const mac = process.platform === 'darwin';
const maxPackageSize = 768 * 1024 * 1024;

type Update = { latest: FeedRelease; signerSha256: string };
type ReleaseCheck = { current: string; available?: string; update?: Update; approvalRequired?: boolean };
type Policy = { automatic?: boolean; requireApproval?: boolean; updateTime?: string; windowsSignerSha256?: string; macSignerSha256?: string };

type UpdatePreferences = { automatic?: boolean; requireApproval?: boolean; updateTime?: string };

export function validateWindowsUpdatePreferences(value: unknown): UpdatePreferences {
    if (value === undefined) return {};
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw new OperatorError('WINDOWS_UPDATE must be a JSON object.');
    }
    const preferences = value as UpdatePreferences;
    for (const key of ['automatic', 'requireApproval'] as const) {
        if (preferences[key] !== undefined && typeof preferences[key] !== 'boolean') {
            throw new OperatorError(`WINDOWS_UPDATE.${key} must be true or false.`);
        }
    }
    if (preferences.updateTime !== undefined &&
        (typeof preferences.updateTime !== 'string' || !/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(preferences.updateTime))) {
        throw new OperatorError('WINDOWS_UPDATE.updateTime must be a local time in 24-hour HH:mm format.');
    }
    return preferences;
}

async function readWindowsUpdatePreferences(): Promise<UpdatePreferences> {
    const contents = await fs.readFile(windowsServiceConfig, 'utf8').catch(error => {
        if (error.code === 'ENOENT') return '{}';
        throw error;
    });
    return validateWindowsUpdatePreferences(JSON.parse(contents.replace(/^\uFEFF/, '')).WINDOWS_UPDATE);
}

export function resolveWindowsUpdateSettings(value: unknown, legacy: UpdatePreferences = {}) {
    const preferences = validateWindowsUpdatePreferences(value);
    return {
        automatic: preferences.automatic ?? legacy.automatic ?? true,
        requireApproval: preferences.requireApproval ?? legacy.requireApproval ?? false,
        updateTime: preferences.updateTime ?? legacy.updateTime ?? '03:15',
    };
}

export async function loadWindowsUpdateSettings(directory: string) {
    const preferences = await readWindowsUpdatePreferences();
    const contents = await fs.readFile(path.join(directory, 'update-policy.json'), 'utf8').catch(error => {
        if (error.code === 'ENOENT') return '{}';
        throw error;
    });
    const policy = JSON.parse(contents.replace(/^\uFEFF/, '')) as Policy;
    const settings = resolveWindowsUpdateSettings(preferences, policy);
    const trustedPolicy = /^[a-fA-F0-9]{64}$/.test(policy.windowsSignerSha256 ?? '');
    let taskRegistered = false;
    if (process.platform === 'win32') {
        try {
            await execute('schtasks.exe', ['/Query', '/TN', 'Spark Router Update'], { windowsHide: true });
            taskRegistered = true;
        } catch {
            // A missing or inaccessible task cannot run scheduled updates.
        }
    }
    const ready = trustedPolicy && taskRegistered;
    const missing = [
        !trustedPolicy && 'trusted signing policy',
        !taskRegistered && 'Windows scheduled task',
    ].filter(Boolean);
    return {
        ...settings,
        trustedPolicy,
        taskRegistered,
        ready,
        readinessMessage: !settings.automatic
            ? 'Scheduled updates are disabled.'
            : ready
                ? `Automatic updates are configured for ${settings.updateTime}.`
                : `Automatic updates are not configured. Missing: ${missing.join(' and ')}.`,
    };
}

function httpsURL(value: string): URL {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) throw new OperatorError('Update URLs must use HTTPS.');
    return url;
}

async function installedVersion(directory: string): Promise<string> {
    const version = (await fs.readFile(path.join(directory, 'version.txt'), 'utf8').catch(() => '1.0.0')).trim();
    if (!isReleaseVersion(version)) throw new OperatorError('The installed router version is invalid.');
    return version;
}

async function boundedBody(response: Response, limit: number): Promise<Buffer> {
    if (!response.body) throw new OperatorError('The release feed is empty.');
    const reader = response.body.getReader();
    const parts: Buffer[] = [];
    let size = 0;
    try {
        for (;;) {
            const { done, value } = await reader.read();
            if (done) return Buffer.concat(parts);
            size += value.byteLength;
            if (size > limit) throw new OperatorError('The release feed exceeds its size limit.');
            parts.push(Buffer.from(value));
        }
    } finally {
        await reader.cancel().catch(() => undefined);
    }
}

async function findUpdate(directory: string, mode: 'check' | 'install' | 'automatic', timeout = 15_000): Promise<ReleaseCheck | undefined> {
    const automatic = mode === 'automatic';
    const contents = await fs.readFile(path.join(directory, 'update-policy.json'), 'utf8').catch(() => '');
    if (!contents && automatic) return undefined;
    if (!contents) throw new OperatorError('Update policy has not been configured by an administrator.');
    const policy = JSON.parse(contents.replace(/^\uFEFF/, '')) as Policy;
    const windows = process.platform === 'win32';
    const preferences = windows ? await readWindowsUpdatePreferences() : {};
    const enabled = preferences.automatic ?? policy.automatic;
    if (automatic && (windows ? enabled === false : enabled !== true)) return undefined;
    const current = await installedVersion(directory);
    // Both platforms read a YAML feed. The installer is pinned to the SPARK signing certificate provisioned at install time.
    const signerSha256 = windows ? policy.windowsSignerSha256 : policy.macSignerSha256;
    if (!/^[a-fA-F0-9]{64}$/.test(signerSha256 ?? '')) {
        throw new OperatorError(`The expected SPARK ${windows ? 'Windows' : 'macOS'} signing certificate has not been configured.`);
    }
    const response = await fetch(windows ? windowsFeed : macFeed, { redirect: 'error', signal: AbortSignal.timeout(timeout) });
    if (!response.ok) throw new OperatorError('The update feed is unavailable.');
    const feed = (await boundedBody(response, 64 * 1024)).toString('utf8');
    const latest = windows ? parseWindowsRelease(feed) : parseMacRelease(feed);
    if (!isNewerRelease(latest.version, current)) return { current };
    return {
        current,
        available: latest.version,
        update: { latest, signerSha256: signerSha256!.toUpperCase() },
        approvalRequired: windows && (preferences.requireApproval ?? policy.requireApproval) === true,
    };
}

const startupInterval = 24 * 60 * 60 * 1000;

async function writeStartupStatus(directory: string, current: string, available?: string, checked = false): Promise<void> {
    const status = path.join(directory, 'update-status');
    const temporary = path.join(status, randomUUID());
    try {
        await fs.writeFile(temporary, JSON.stringify({ checkedAt: Date.now(), current, available, checked }), { flag: 'wx', mode: 0o644 });
        await fs.rename(temporary, path.join(status, 'startup.json'));
    } finally {
        await fs.rm(temporary, { force: true });
    }
}

export async function checkForStartupUpdate(directory: string): Promise<void> {
    try {
        // A missing policy is normal and should avoid both network requests and cache creation.
        await fs.access(path.join(directory, 'update-policy.json'));
        const current = await installedVersion(directory);
        const cached = await fs.readFile(path.join(directory, 'update-status', 'startup.json'), 'utf8')
            .then(value => JSON.parse(value), () => null).catch(() => null);
        const age = Date.now() - (cached?.checkedAt ?? 0);
        if (cached?.current === current && typeof cached.checked === 'boolean' && age >= 0 && age < startupInterval) return;

        // Record the attempt before contacting the feed so crash loops and outages are also throttled.
        await writeStartupStatus(directory, current);
        const release = await findUpdate(directory, 'check', 5000);
        await writeStartupStatus(directory, current, release?.available, true);
    } catch {
        // Startup checks are advisory. The Router Updates command still permits a fresh manual check.
    }
}

async function download(artifact: FeedRelease, destination: string): Promise<void> {
    const response = await fetch(httpsURL(artifact.url), { redirect: 'error', signal: AbortSignal.timeout(300_000) });
    if (!response.ok || !response.body) throw new OperatorError('An update package could not be downloaded.');
    const hash = createHash('sha512');
    const output = createWriteStream(destination, { flags: 'wx', mode: 0o600 });
    let size = 0;
    await import('node:stream/promises').then(({ pipeline }) =>
        pipeline(
            response.body!,
            async function* (source) {
                for await (const chunk of source) {
                    size += chunk.byteLength;
                    if (size > maxPackageSize) throw new OperatorError('An update package exceeds its size limit.');
                    hash.update(chunk);
                    yield chunk;
                }
            },
            output,
        ),
    );
    if (hash.digest('base64') !== artifact.sha512) throw new OperatorError('An update package failed checksum verification.');
}

async function verifyMacPackage(file: string, expected: { version: string; signerSha256: string }): Promise<void> {
    // Gatekeeper accepts any notarized Developer ID package, so also pin the signer and the signed package metadata.
    await execute('/usr/sbin/spctl', ['--assess', '--type', 'install', file], { timeout: 60_000 });
    const { stdout } = await execute('/usr/sbin/pkgutil', ['--check-signature', file], { timeout: 60_000 });
    if (parsePackageSignerSha256(stdout) !== expected.signerSha256) throw new Error('Unexpected package signer.');
    const expanded = `${file}.expanded`;
    try {
        await execute('/usr/sbin/pkgutil', ['--expand', file, expanded], { timeout: 120_000 });
        // A component package keeps PackageInfo at its root; a product archive nests it inside each component.
        const candidates = [path.join(expanded, 'PackageInfo'),
            ...(await fs.readdir(expanded)).filter(entry => entry.endsWith('.pkg')).map(entry => path.join(expanded, entry, 'PackageInfo'))];
        const infos = await Promise.all(candidates.map(candidate => fs.readFile(candidate, 'utf8').then(parsePackageInfo, () => undefined)));
        const router = infos.filter(info => info?.identifier === macPackageIdentifier);
        if (router.length !== 1 || router[0]!.version !== expected.version) throw new Error('Unexpected package metadata.');
    } finally {
        await fs.rm(expanded, { recursive: true, force: true });
    }
}

async function verifyInstaller(file: string, expected?: { version: string; signerSha256: string }): Promise<void> {
    try {
        if (mac) {
            if (!expected) throw new Error('macOS packages require a pinned signer.');
            await verifyMacPackage(file, expected);
            return;
        }
        const powershell = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
        const literal = file.replace(/'/g, "''");
        // Product metadata is part of the signed executable. Reject relabelled older packages.
        const verifyPublisher = expected ? `
            $hash = [Security.Cryptography.SHA256]::Create()
            $fingerprint = [BitConverter]::ToString($hash.ComputeHash($signature.SignerCertificate.RawData)).Replace('-', '')
            if ($fingerprint -cne '${expected.signerSha256}') { exit 1 }
            $info = [Diagnostics.FileVersionInfo]::GetVersionInfo('${literal}')
            if ($info.ProductName -cne 'SPARK Router' -or $info.ProductVersion -cne '${expected.version}') { exit 1 }
        ` : '';
        await execute(powershell, [
            '-NoProfile', '-NonInteractive', '-Command',
            `$ErrorActionPreference = 'Stop'; $signature = Get-AuthenticodeSignature -LiteralPath '${literal}'; if ($signature.Status -ne 'Valid') { exit 1 }; ${verifyPublisher}`,
        ], { timeout: 60_000, windowsHide: true });
    } catch {
        throw new OperatorError('The operating system could not verify the update installer signature.');
    }
}

// The cache lives beside the elevated helper and is only reused for matching feed bytes.
async function matchesCachedRelease(file: string, sha512: string): Promise<boolean> {
    try {
        const hash = createHash('sha512');
        for await (const chunk of createReadStream(file)) hash.update(chunk);
        return hash.digest('base64') === sha512;
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
        throw error;
    }
}

export async function updateAction(directory: string, action: string, healthy: () => Promise<void>, approvedVersion?: string): Promise<string> {
    if (action === 'update-status') {
        return (await fs.readFile(path.join(directory, 'update-result.txt'), 'utf8').catch(() => 'No update attempts recorded.')).trim();
    }
    if (process.platform === 'darwin' && action === 'auto-update') return 'Automatic updates are disabled on macOS.';
    const mode = action === 'auto-update' ? 'automatic' : action === 'check-update' ? 'check' : 'install';
    const release = await findUpdate(directory, mode);
    if (!release) return 'Automatic updates are disabled.';
    await writeStartupStatus(directory, release.current, release.available, true).catch(() => undefined);
    if (!release.update) return `SPARK Router ${release.current} is up to date.`;
    if (action === 'check-update') return `SPARK Router ${release.update.latest.version} is available. Installed version: ${release.current}.`;
    const { update } = release;
    const downloadOnly = mode === 'automatic' && release.approvalRequired === true;
    if (mode === 'install' && (release.approvalRequired || approvedVersion !== undefined) && approvedVersion !== release.available) {
        throw new OperatorError('The available release changed or was not approved. Check for updates and approve the current release.');
    }
    const lock = path.join(directory, '.router-control.lock');
    await fs.mkdir(lock).catch(() => {
        throw new OperatorError('Another router maintenance operation is in progress.');
    });
    let stage: string | undefined;
    try {
        // A concurrent update may have finished while this process was fetching the manifest.
        if (await installedVersion(directory) !== release.current) {
            throw new OperatorError('The installed version changed during the update check. Check again before installing.');
        }
        if (!downloadOnly) await healthy();
        for (const entry of await fs.readdir(directory)) {
            if (entry.startsWith('.router-update-stage-')) await fs.rm(path.join(directory, entry), { recursive: true, force: true });
        }
        stage = await fs.mkdtemp(path.join(directory, '.router-update-stage-'));
        const extension = mac ? 'pkg' : 'exe';
        const upgrade = path.join(stage, `upgrade.${extension}`);
        const pending = path.join(directory, `pending-update.${extension}`);
        const cached = await matchesCachedRelease(pending, update.latest.sha512);
        if (cached) await fs.copyFile(pending, upgrade);
        else await download(update.latest, upgrade);
        await verifyInstaller(upgrade, { version: update.latest.version, signerSha256: update.signerSha256 });
        if (downloadOnly) {
            if (!cached) await fs.rename(upgrade, pending);
            const result = `SPARK Router ${update.latest.version} downloaded and verified. Open Check for Updates to approve installation.`;
            await fs.writeFile(path.join(directory, 'update-result.txt'), `${result}\n`, { mode: 0o644 });
            await fs.rm(stage, { recursive: true, force: true });
            await fs.rmdir(lock);
            return result;
        }
        // The runner owns a separate verified copy before it stops the services.
        await fs.rm(pending, { force: true });
        await fs.writeFile(path.join(directory, 'update-result.txt'), `Installing SPARK Router ${release.update.latest.version}.\n`, { mode: 0o644 });
        const runner = path.join(stage, mac ? 'update-runner' : 'update-runner.exe');
        // The package must be able to replace the original maintenance executable, especially on Windows.
        await fs.copyFile(process.execPath, runner);
        if (mac) await fs.chmod(runner, 0o700);
        await new Promise<void>((resolve, reject) => {
            const child = spawn(runner, ['run-update', String(process.pid), update.latest.version, release.current, 'no-rollback'], {
                detached: true,
                stdio: 'ignore',
                windowsHide: true,
            });
            child.once('error', reject);
            child.once('spawn', () => {
                child.unref();
                resolve();
            });
        });
        return `SPARK Router ${release.update.latest.version} is being installed. Reopen SPARK Router to check the update result.`;
    } catch (error) {
        await Promise.allSettled([fs.rmdir(lock), ...(stage ? [fs.rm(stage, { recursive: true, force: true })] : [])]);
        throw error;
    }
}

type ServiceControl = {
    stop: () => Promise<void>;
    healthy: () => Promise<void>;
    startRouter: () => Promise<void>;
    startChecker: () => Promise<void>;
};

export async function runUpdate(parent: number, version: string, previous: string, services: ServiceControl, noRollback = false): Promise<void> {
    const stage = path.dirname(process.execPath);
    const directory = path.dirname(stage);
    const lock = path.join(directory, '.router-control.lock');
    // A regular helper invocation must never clean up another install's maintenance lock.
    if (!path.basename(stage).startsWith('.router-update-stage-')) {
        throw new OperatorError('Invalid update runner directory.');
    }
    let recoveryNeeded = false;
    const apply = async(name: string, expected: string) => {
        // On Windows the service processes have to release their binaries before the installer copies them.
        recoveryNeeded = true;
        await services.stop();
        const extension = mac ? 'pkg' : 'exe';
        const payload = path.join(stage, `${name}.${extension}`);
        if (mac) {
            await execute('/usr/sbin/installer', ['-pkg', payload, '-target', '/'], { timeout: 300_000 });
        } else {
            await execute(payload, ['/S'], { timeout: 300_000, windowsHide: true });
        }
        if ((await installedVersion(directory)) !== expected) throw new Error('Installed version does not match the release.');
        await services.healthy();
        recoveryNeeded = false;
    };
    let result = 'Update did not start.';
    try {
        if (!Number.isSafeInteger(parent) || parent <= 0 || !isReleaseVersion(version) || !isReleaseVersion(previous)) {
            throw new OperatorError('Invalid update runner invocation.');
        }
        let exited = false;
        for (let attempt = 0; attempt < 100; attempt++) {
            try {
                process.kill(parent, 0);
            } catch (error) {
                if (error && typeof error === 'object' && 'code' in error && error.code === 'ESRCH') {
                    exited = true;
                    break;
                }
                throw error;
            }
            await delay(250);
        }
        if (!exited) throw new Error('The updater could not release the installed executable.');
        try {
            await apply('upgrade', version);
            result = `SPARK Router ${version} installed and passed its startup check.`;
        } catch {
            if (noRollback) {
                result = `SPARK Router ${version} did not install or pass its startup check. Manual recovery is required.`;
                return;
            }
            result = 'Update failed and recovery was unsuccessful. Contact support.';
            await apply('rollback', previous);
            result = `Update failed. SPARK Router ${previous} was restored and passed its startup check.`;
        }
    } finally {
        if (recoveryNeeded) {
            // The installer may have failed after stopping or replacing service registrations.
            let routerHealthy = false;
            let checkerStarted = false;
            try {
                await services.startRouter();
                await services.healthy();
                routerHealthy = true;
            } catch {
                // Still bring back the checker when possible so it can recover the router.
            }
            try {
                await services.startChecker();
                checkerStarted = true;
            } catch {
                // Retain the update failure and report the need for manual recovery.
            }
            result = routerHealthy && checkerStarted
                ? 'The update failed. The router and health checker were restarted using the installed files.'
                : `${result} The router or health checker could not be recovered automatically.`;
        }
        // Release the maintenance lock even if writing the operator-facing result fails.
        try {
            await fs.writeFile(path.join(directory, 'update-result.txt'), `${result}\n`, { mode: 0o644 });
        } finally {
            await fs.rmdir(lock);
            // Windows keeps the runner executable open until it exits. The next run removes it.
            if (mac) await fs.rm(stage, { recursive: true, force: true });
            else {
                for (const filename of ['upgrade.exe', 'rollback.exe']) await fs.rm(path.join(stage, filename), { force: true });
            }
        }
    }
}
