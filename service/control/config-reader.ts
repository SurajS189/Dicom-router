import fs from 'node:fs';
import path from 'node:path';
import { parse as parseCommentJson } from 'comment-json';
import { DPAPI_PREFIX, resolveConfigSecretsReadOnly } from '../../router-manager/configuration-manager/secret-store';
import { OperatorError, readConfig } from './local-diagnostics';

/** Read the managed router config and resolve its protected values for the current service identity. */
export function readServiceConfig(configPath: string): Record<string, unknown> {
    const config = readConfig(fs.readFileSync(configPath, 'utf8').replace(/^\uFEFF/, ''));
    // UI and background helpers must not mutate credentials while inspecting config.
    return resolveConfigSecretsReadOnly(config);
}

/** The elevated Windows UI cannot decrypt secrets protected by the LocalSystem service account. */
export function readOrthancServiceConfig(configPath: string): Record<string, unknown> {
    const config = readConfig(fs.readFileSync(configPath, 'utf8').replace(/^\uFEFF/, ''));
    if (process.platform !== 'win32') return resolveConfigSecretsReadOnly(config);
    const stored = config.ORTHANC_API_PASSWORD;
    if (typeof stored !== 'string' || !stored.startsWith(DPAPI_PREFIX)) return config;

    // Orthanc's generated configuration contains the credential it is actually using.
    // Read it only for local Orthanc operations, without changing either configuration file.
    const username = config.ORTHANC_API_USERNAME;
    if (typeof username !== 'string' || !username) throw new OperatorError('Orthanc REST API username is missing from the router configuration.');
    try {
        const orthancPath = path.join(path.dirname(configPath), 'Orthanc', 'orthanc.json');
        const orthanc = parseCommentJson(fs.readFileSync(orthancPath, 'utf8').replace(/^\uFEFF/, ''), undefined, false) as { RegisteredUsers?: Record<string, unknown> };
        const users = orthanc.RegisteredUsers;
        const password = users && Object.prototype.hasOwnProperty.call(users, username) ? users[username] : undefined;
        if (typeof password === 'string' && password) return { ...config, ORTHANC_API_PASSWORD: password };
    } catch {
        // Report one safe error whether the file is absent, unreadable or malformed.
    }
    throw new OperatorError('The active Orthanc REST credential could not be read. Check the generated Orthanc configuration.');
}
