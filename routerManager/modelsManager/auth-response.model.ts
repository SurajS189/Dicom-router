/**
 * @file  auth-response.model.ts
 * @description Defines the auth response model.
 * @author Quest-Global  
 */

export type AuthResponse = {
    idToken: string;
    accessToken?: string;
    expiresIn?: number;
    refreshToken?: string;
    tokenType?: string;
}