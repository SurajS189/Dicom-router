/**
 * @file startup-validation.ts
 * @description Checks the configuration the router needs before it starts (R-16, R-18, R1-5816).
 * @author Quest-Global
 */

import { EnvironmentConfig } from '../models-manager';

const REQUIRED_KEYS: (keyof EnvironmentConfig)[] = ['SERVER_API_URL', 'SERVER_API_USERNAME', 'SERVER_API_PASSWORD', 'ORTHANC_STATUS_URL', 'DICOM_MODALITIES'];
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Returns an error message when the backend URL is not https, or plain http to loopback. */
export function validateBackendUrl(value: string): string | null {
    let url: URL;
    try {
        url = new URL(value);
    } catch {
        return 'SERVER_API_URL is not a valid URL.';
    }
    if (url.protocol === 'https:') return null;
    if (url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname)) return null;
    return 'SERVER_API_URL must use https://. Plain http:// is only allowed for localhost.';
}

/** Returns one message per problem. An empty array means the router may start. */
export function validateStartupConfig(config: Partial<EnvironmentConfig>): string[] {
    const errors: string[] = [];

    for (const key of REQUIRED_KEYS) {
        const value = config[key];
        const missing = value === undefined || value === null || (typeof value === 'string' && value.trim() === '');
        if (missing) errors.push(`${key} is missing from config.json.`);
    }

    if (config.SERVER_API_URL && config.SERVER_API_URL.trim() !== '') {
        const urlError = validateBackendUrl(config.SERVER_API_URL);
        if (urlError) errors.push(urlError);
    }

    const modalities = config.DICOM_MODALITIES;
    if (modalities !== undefined && modalities !== null && (typeof modalities !== 'object' || Array.isArray(modalities))) {
        errors.push('DICOM_MODALITIES must be an object.');
    }

    return errors;
}
