/**
 * @file  auth-client.ts
 * @description Defines the APIs to fetch token.
 * @author Quest-Global  
 */

import axios from 'axios';
import { ENVIRONMENT } from '../configurationManager';
import { CONSTANT } from '../utilities';
import { AuthResponse } from '../modelsManager/auth-response.model';

const API_BASE = ENVIRONMENT.SERVER_API_URL || CONSTANT.SERVER_API_URL;

let cachedToken: string | undefined = undefined;
let tokenExpiry: number | undefined = undefined;

export class AuthClient {
    private static async login(): Promise<string | undefined> {
        try {
            const response = await axios.post<AuthResponse>(`${API_BASE}/auth/token`, {
                username: ENVIRONMENT.SERVER_API_USERNAME,
                password: ENVIRONMENT.SERVER_API_PASSWORD,
            });
            const data = response.data;
            cachedToken = data.accessToken;
            tokenExpiry = Date.now() + (data.expiresIn ?? 60 - 30) * 1000;
            return cachedToken;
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
