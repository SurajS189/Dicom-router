/**
 * @file  auth-client.ts
 * @description Defines the APIs to fetch token.
 * @author Quest-Global  
 */

import axios from 'axios';
import { ENVIRONMENT } from '../configurationManager';
import { CONSTANT, retry } from '../utilities';
import { AuthResponse } from '../modelsManager/auth-response.model';

const API_BASE = ENVIRONMENT.SERVER_API_URL || CONSTANT.SERVER_API_URL;

let cachedToken: string | undefined = undefined;
let tokenExpiry: number | undefined = undefined;

export class AuthClient {
    private static async login(retryCount: number = CONSTANT.API_RETRY_COUNT, delay: number = CONSTANT.RETRY_DELAY_MS): Promise<string | undefined> {
        if (!ENVIRONMENT.SERVER_API_USERNAME || !ENVIRONMENT.SERVER_API_PASSWORD) {
            throw new Error('Missing API credentials');
        }

        if (!API_BASE || !/^https?:\/\//.test(API_BASE)) {
            throw new Error('Invalid API base URL');
        }

        try {
            return await retry(async () => {
                const response = await axios.post<AuthResponse>(`${API_BASE}/auth/token`, {
                    username: ENVIRONMENT.SERVER_API_USERNAME,
                    password: ENVIRONMENT.SERVER_API_PASSWORD,
                });
                const data = response.data;

                if (!data.accessToken || typeof data.accessToken !== 'string') {
                    throw new Error('Invalid access token received');
                }

                cachedToken = data.accessToken;
                tokenExpiry = Date.now() + ((data.expiresIn ?? CONSTANT.DEFAULT_EXPIRATION_TIME_SECONDS) - CONSTANT.TOKEN_EXPIRATION_BUFFER_SECONDS) * CONSTANT.MILLISECONDS_PER_SECOND;
                return cachedToken;
            }, retryCount, delay);
        } catch (err) {
            console.error('Auth login failed: ', err);
            throw err;
        }
    }

    static async getToken(): Promise<string | undefined> {
        if (cachedToken && tokenExpiry && Date.now() < tokenExpiry) {
            return cachedToken;
        }
        return this.login();
    }
}
