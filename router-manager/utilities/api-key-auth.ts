/**
 * @file api-key-auth.ts
 * @description Express middleware (VAPT Nov-26 R-04, R-05, R1-5812). The caller sends the key in the
 *              X-API-Key header. The router stores only the SHA-256 hash of the key (MANAGER_API_KEY_HASH)
 *              and compares in constant time. Enforcement activates when a hash is provisioned;
 *              while it is absent, requests pass through for the legacy-client rollout window.
 */

import crypto from 'crypto';
import { NextFunction, Request, Response } from 'express';

const API_KEY_HEADER = 'x-api-key';
const SHA256_HEX = /^[0-9a-f]{64}$/;

function sha256Hex(value: string): string {
    return crypto.createHash('sha256').update(value).digest('hex');
}

export function apiKeyAuth(getExpectedHash: () => string | undefined) {
    return (req: Request, res: Response, next: NextFunction) => {
        const presentedKey = req.header(API_KEY_HEADER);
        const expectedHash = getExpectedHash();

        // Existing sites have callers that do not send this header yet. The next release
        // provisions the hash alongside client support; once present, fail closed.
        if (!expectedHash) return next();
        if (!presentedKey || !SHA256_HEX.test(expectedHash)) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        const presented = Buffer.from(sha256Hex(presentedKey), 'hex');
        const expected = Buffer.from(expectedHash, 'hex');
        if (!crypto.timingSafeEqual(presented, expected)) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        return next();
    };
}
