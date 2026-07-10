/**
 * @file  auth-client.ts
 * @description Defines the APIs to fetch token.
 * @author Quest-Global
 */

import axios from 'axios';
import { ENVIRONMENT } from '../configuration-manager';
import { CONSTANT, loggerService, withRetry } from '../utilities';
import { AuthResponse } from '../models-manager';
import { inspect } from 'util';

const API_BASE = ENVIRONMENT.SERVER_API_URL || CONSTANT.SERVER_API_URL;

let cachedToken: string | undefined = undefined;
let tokenExpiry: number | undefined = undefined;
const tokenRetryCount: number = ENVIRONMENT.TOKEN_RETRY_COUNT ?? CONSTANT.TOKEN_RETRY_COUNT;

export class AuthClient {
    /**
     * Authenticate with the API and retrieve a new access token.
     * Uses configured credentials and retries the request on failure.
     *
     * @param retryCount - Number of retry attempts (default: CONSTANT.API_RETRY_COUNT)
     * @returns A valid access token as a string
     */
    private static async login(retryCount: number = tokenRetryCount): Promise<string | undefined> {
        if (!ENVIRONMENT.SERVER_API_USERNAME || !ENVIRONMENT.SERVER_API_PASSWORD) {
            throw new Error('Missing API credentials');
        }

        if (!API_BASE || !/^https?:\/\//.test(API_BASE)) {
            throw new Error('Invalid API base URL');
        }

        try {
            return await withRetry(async() => {
                console.log('Env: ', ENVIRONMENT.SERVER_API_USERNAME, ENVIRONMENT.SERVER_API_PASSWORD, API_BASE);
                const response = await axios.post<AuthResponse>(`${API_BASE}/auth/token`, {
                    username: ENVIRONMENT.SERVER_API_USERNAME,
                    password: ENVIRONMENT.SERVER_API_PASSWORD,
                });
                const {data} = response;

                if (!data.accessToken || typeof data.accessToken !== 'string') {
                    throw new Error('Invalid access token received');
                }

                cachedToken = data.accessToken;
                tokenExpiry = Date.now() + ((data.expiresIn ?? CONSTANT.DEFAULT_EXPIRATION_TIME_SECONDS) - CONSTANT.TOKEN_EXPIRATION_BUFFER_SECONDS) * CONSTANT.MILLISECONDS_PER_SECOND;
                return cachedToken;
            }, 'login', retryCount);
        } catch (error) {
            loggerService.error(`AuthClient: login, Auth login failed: ${inspect(error)}`);
            throw error;
        }
    }

    /**
     * Retrieve a cached access token if it's still valid,
     * or authenticate to get a new one if the token is expired or missing.
     *
     * @returns A valid access token as a string, or undefined if authentication fails
     */
    static async getToken(): Promise<string | undefined> {
        if (cachedToken && tokenExpiry && Date.now() < tokenExpiry) {
            return cachedToken;
        }
        return this.login();
    }
}
