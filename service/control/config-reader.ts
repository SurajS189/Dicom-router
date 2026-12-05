import fs from 'node:fs';
import { resolveConfigSecretsReadOnly } from '../../router-manager/configuration-manager/secret-store';
import { readConfig } from './local-diagnostics';

/** Read the managed router config and resolve its protected values for the current service identity. */
export function readServiceConfig(configPath: string): Record<string, unknown> {
    const config = readConfig(fs.readFileSync(configPath, 'utf8').replace(/^\uFEFF/, ''));
    // UI and background helpers must not mutate credentials while inspecting config.
    return resolveConfigSecretsReadOnly(config);
}
