import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import cron from 'node-cron';
import CONSTANT from '../../router-manager/utilities/constant';
import { checkModality, cloudStatus, connectivityStatus, editModalities, modalityEchoResult, modalitySnapshot, OperatorError, readConfig, verifyModalities } from './local-diagnostics';
import { daemonPlist, routerService, runServiceCommand, windowsServiceConfig } from './service-actions';
import { resolveWindowsUpdateSettings, validateWindowsUpdatePreferences } from './router-update';
import { queueModalitySync } from './modality-sync';
import { listSupportLogs, sendSupportLogs } from './support-logs';
import { readOrthancServiceConfig, readServiceConfig } from './config-reader';

const mac = process.platform === 'darwin';
const installDir = path.dirname(process.execPath);
// The Windows service uses the LocalSystem profile, even when a different administrator opens the tray.
const config = mac ? path.join(os.homedir(), '.spark-dicom-router', 'config.json') : windowsServiceConfig;
const backup = `${config}.previous`;

const trayActions = ['modalities', 'cloud', 'connectivity', 'echo', 'echo-result', 'support-list', 'support-send'] as const;
const configOperations = ['current', 'validate', 'install', 'restore', 'finish', 'validate-modalities', 'install-modalities', 'verify-modalities', 'queue-modality-sync', ...trayActions] as const;
type ConfigOperation = typeof configOperations[number];

export function isConfigOperation(operation: string): operation is ConfigOperation {
    return configOperations.some(candidate => candidate === operation);
}

export function isTrayConfigAction(operation: string): operation is typeof trayActions[number] {
    return trayActions.some(candidate => candidate === operation);
}

// Validate the incoming file before either service is stopped.
function configPort(contents: string): number {
    const value = JSON.parse(contents);
    if (!value || Array.isArray(value) || typeof value !== 'object') {
        throw new Error('Select a router configuration JSON object.');
    }
    for (const key of ['ORTHANC_MANAGER_PORT', 'FHIR_PORT', 'HL7_PORT', 'LABMAT_PORT']) {
        const port = value[key];
        if (port !== undefined && (!Number.isInteger(port) || port < 1 || port > 65535)) {
            throw new Error(`${key} must be an integer between 1 and 65535.`);
        }
    }
    const { DICOM_CLOUD_UPLOAD_MODE: uploadMode } = value;
    if (uploadMode !== undefined && uploadMode !== 'all' && uploadMode !== 'sr-only') {
        throw new Error('DICOM_CLOUD_UPLOAD_MODE must be "all" or "sr-only".');
    }
    const modalities = value.DICOM_MODALITIES;
    if (!modalities || typeof modalities !== 'object' || Array.isArray(modalities) || Object.keys(modalities).length === 0) {
        throw new OperatorError('Add at least one DICOM modality before installing this configuration. Confirm each configured AE title matches the modality calling AE title.');
    }
    if (value.HEALTH_CHECK_CRON_SCHEDULE !== undefined && (typeof value.HEALTH_CHECK_CRON_SCHEDULE !== 'string' || !cron.validate(value.HEALTH_CHECK_CRON_SCHEDULE))) {
        throw new Error('HEALTH_CHECK_CRON_SCHEDULE must be a valid cron schedule.');
    }
    if (process.platform === 'win32') validateWindowsUpdatePreferences(value.WINDOWS_UPDATE);
    return value.ORTHANC_MANAGER_PORT ?? CONSTANT.ORTHANC.PORT;
}

function writeConfig(contents: string): void {
    // Stage alongside config.json so the final rename stays on the same filesystem.
    const temporary = fs.mkdtempSync(path.join(path.dirname(config), '.replace-'));
    try {
        const staged = path.join(temporary, 'config.json');
        fs.writeFileSync(staged, contents, { mode: 0o600 });
        fs.renameSync(staged, config);
    } finally {
        fs.rmSync(temporary, { recursive: true });
    }
}

export function withWindowsUpdateDefaults(contents: string, legacy: Parameters<typeof resolveWindowsUpdateSettings>[1]): string {
    const current = JSON.parse(contents.replace(/^\uFEFF/, ''));
    const effective = resolveWindowsUpdateSettings(current.WINDOWS_UPDATE, legacy);
    validateWindowsUpdatePreferences(effective);
    if (Object.keys(effective).every(key => Object.prototype.hasOwnProperty.call(current.WINDOWS_UPDATE ?? {}, key))) return contents;
    return `${JSON.stringify({ ...current, WINDOWS_UPDATE: { ...current.WINDOWS_UPDATE, ...effective } }, null, 2)}\n`;
}

function readLegacyUpdateSettings() {
    const policy = path.join(installDir, 'update-policy.json');
    try {
        return JSON.parse(fs.readFileSync(policy, 'utf8').replace(/^\uFEFF/, ''));
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
        throw error;
    }
}

// The installer calls this before starting the services, including on upgrades.
export function initializeWindowsUpdateSettings(): void {
    const previous = fs.readFileSync(config, 'utf8');
    const contents = withWindowsUpdateDefaults(previous, readLegacyUpdateSettings());
    if (contents !== previous) writeConfig(contents);
}

export function saveWindowsUpdateSettings(mode: string, time: string, applySchedule: () => void): void {
    if (!['automatic', 'approval', 'disabled'].includes(mode)) throw new OperatorError('Choose an update mode.');
    if (!time) throw new OperatorError('Enter the update time in 24-hour HH:mm format.');
    const preferences = validateWindowsUpdatePreferences({
        automatic: mode !== 'disabled', requireApproval: mode === 'approval', updateTime: time,
    });
    const previous = fs.readFileSync(config, 'utf8');
    const current = JSON.parse(previous.replace(/^\uFEFF/, ''));
    writeConfig(`${JSON.stringify({ ...current, WINDOWS_UPDATE: { ...current.WINDOWS_UPDATE, ...preferences } }, null, 2)}\n`);
    try {
        applySchedule();
    } catch {
        writeConfig(previous);
        throw new OperatorError('The Windows update schedule could not be applied. Your previous settings were restored.');
    }
}

export async function editConfig(operation: ConfigOperation, selected?: string): Promise<string> {
    if (operation === 'queue-modality-sync') {
        await queueModalitySync(config, readConfig(fs.readFileSync(backup, 'utf8')), readConfig(fs.readFileSync(config, 'utf8')));
        return '';
    }
    if (operation === 'support-list') return JSON.stringify(await listSupportLogs(path.dirname(config)));
    if (operation === 'support-send') return sendSupportLogs(readServiceConfig(config), path.dirname(config), selected);
    if (operation === 'modalities') {
        return JSON.stringify(modalitySnapshot(readConfig(fs.readFileSync(config, 'utf8').replace(/^\uFEFF/, ''))));
    }
    if (['cloud', 'connectivity', 'echo', 'echo-result', 'verify-modalities'].includes(operation)) {
        const current = ['echo', 'echo-result', 'verify-modalities'].includes(operation)
            ? readOrthancServiceConfig(config) : readServiceConfig(config);
        if (operation === 'cloud') return cloudStatus(current);
        if (operation === 'connectivity') return JSON.stringify(await connectivityStatus(current));
        if (operation === 'verify-modalities') return verifyModalities(current);
        if (operation === 'echo-result') return JSON.stringify(await modalityEchoResult(current, selected ?? ''));
        return checkModality(current, selected ?? '');
    }
    if (operation === 'current') {
        const current = JSON.parse(fs.readFileSync(config, 'utf8'));
        const port = Number(current.ORTHANC_MANAGER_PORT ?? CONSTANT.ORTHANC.PORT);
        if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('The current ORTHANC_MANAGER_PORT is invalid.');
        return String(port);
    }
    if (['validate', 'install', 'validate-modalities', 'install-modalities'].includes(operation)) {
        if (fs.existsSync(backup)) {
            // A failed recovery can restore the old config but leave its byte-identical backup
            // behind if post-restart verification also fails. That duplicate is safe to clear.
            const current = await fs.promises.readFile(config);
            const previous = await fs.promises.readFile(backup);
            if (current.equals(previous)) await fs.promises.unlink(backup);
            else {
                throw new OperatorError(
                    `A configuration backup from an earlier failed replacement exists at ${backup}. Check that ${config} is the configuration you want, then delete the backup and try again.`,
                );
            }
        }
        const contents = operation.endsWith('-modalities') ? editModalities(readConfig(fs.readFileSync(config, 'utf8')), selected!) : fs.readFileSync(selected!, 'utf8');
        let port: number;
        try {
            port = configPort(contents);
        } catch (error) {
            if (error instanceof SyntaxError) throw new Error('The selected file is not valid JSON.');
            throw error;
        }
        if (operation.startsWith('install')) {
            fs.writeFileSync(backup, fs.readFileSync(config), { flag: 'wx', mode: 0o600 });
            try {
                const installed = process.platform === 'win32'
                    ? withWindowsUpdateDefaults(contents, readLegacyUpdateSettings())
                    : contents;
                writeConfig(installed);
            } catch (error) {
                fs.unlinkSync(backup);
                throw error;
            }
        }
        return String(port);
    }
    if (operation === 'restore') {
        writeConfig(fs.readFileSync(backup, 'utf8'));
    } else if (operation === 'finish') {
        fs.unlinkSync(backup);
    }
    return '';
}

export async function editAsServiceUser(operation: ConfigOperation, selected?: string): Promise<string> {
    if (!mac) {
        return editConfig(operation, selected);
    }
    // Only launchctl needs root on macOS. Use the daemon's account for access to its home.
    const name = runServiceCommand('/usr/bin/plutil', ['-extract', 'UserName', 'raw', daemonPlist(routerService)]);
    if (!name || name === 'root') throw new Error('The router service account is missing.');
    // The detached updater runs from a private staging directory. The service account can only
    // execute the installed helper when reading its own configuration.
    const executable = path.basename(installDir).startsWith('.router-update-stage-') ? path.join(path.dirname(installDir), 'ixc-router-control') : process.execPath;
    const args = ['-H', '-u', name, '--', executable, 'config', operation];
    if (selected) args.push(selected);
    try {
        return runServiceCommand('/usr/bin/sudo', args);
    } catch (error) {
        // The child prints only OperatorError messages, so relay them instead of the generic failure.
        if (error && typeof error === 'object' && 'stderr' in error && typeof error.stderr === 'string' && error.stderr.trim()) {
            throw new OperatorError(error.stderr.trim());
        }
        if (operation === 'validate') throw new OperatorError('Could not validate the selected configuration.');
        throw error;
    }
}
