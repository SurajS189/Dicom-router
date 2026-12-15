/**
 * @file router-identity-client.ts
 * @description Fetches the authenticated router site name for worklist institution fallbacks.
 */

import { ENVIRONMENT } from '../configuration-manager';
import { axiosInstance, CONSTANT, loggerService } from '../utilities';

const API_BASE = ENVIRONMENT.SERVER_API_URL || CONSTANT.SERVER_API_URL;
const SITE_NAME_CACHE_MS = 5 * 60 * 1000;
const FAILED_LOOKUP_COOLDOWN_MS = 30 * 1000;

let cachedSiteName: string | undefined;
let cacheUpdatedAt = 0;
let lastAttemptAt = 0;
let pendingLookup: Promise<string | undefined> | undefined;

/**
 * Return the configured router's site name. Cache successful lookups to avoid
 * an API request for every order, and briefly throttle failed lookups
 * while the cloud API is unavailable.
 */
export class RouterIdentityClient {
    static async getSiteName(): Promise<string | undefined> {
        const now = Date.now();
        if (cachedSiteName && now - cacheUpdatedAt < SITE_NAME_CACHE_MS) {
            return cachedSiteName;
        }
        if (pendingLookup) {
            return pendingLookup;
        }
        if (now - lastAttemptAt < FAILED_LOOKUP_COOLDOWN_MS) {
            return undefined;
        }

        lastAttemptAt = now;
        pendingLookup = (async() => {
            try {
                const response = await axiosInstance.get(`${API_BASE}/study/router-identity`);
                const siteName = typeof response.data?.siteName === 'string'
                    ? response.data.siteName.trim()
                    : '';
                cachedSiteName = siteName || undefined;
                cacheUpdatedAt = Date.now();
                if (!cachedSiteName) {
                    loggerService.warn('Router identity returned no site name; missing Institution Name remains unset.');
                }
                return cachedSiteName;
            } catch {
                loggerService.warn('Router identity lookup failed; missing Institution Name remains unset.');
                return undefined;
            } finally {
                pendingLookup = undefined;
            }
        })();

        return pendingLookup;
    }
}
