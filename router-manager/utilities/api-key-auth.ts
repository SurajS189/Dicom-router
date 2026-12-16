/**
 * @file api-key-auth.ts
 * @description Express middleware (VAPT Nov-26 R-04, R-05, R1-5812, R1-5897). The caller sends the key in the
 *              X-API-Key header. The router stores only SHA-256 hashes of the keys (MANAGER_API_KEY_HASH and,
 *              during a rotation, MANAGER_API_KEY_HASH_PREVIOUS) and compares in constant time. A key matching
 *              either hash is accepted. While no valid hash is provisioned, requests pass through for the
 *              legacy-client rollout window (release behaviour).
 */

import crypto from 'crypto';
import { NextFunction, Request, Response } from 'express';

const API_KEY_HEADER = 'x-api-key';
const SHA256_HEX = /^[0-9a-f]{64}$/;

function sha256Hex(value: string): string {
    return crypto.createHash('sha256').update(value).digest('hex');
}

/** Accepts a request whose X-API-Key hashes to any valid hash returned by getExpectedHashes(). */
export function apiKeyAuth(getExpectedHashes: () => Array<string | undefined>) {
    return (req: Request, res: Response, next: NextFunction) => {
        const presentedKey = req.header(API_KEY_HEADER);
        const hashes = getExpectedHashes().filter((h): h is string => Boolean(h));
        // Existing sites have callers that do not send this header yet; once a hash is provisioned, fail closed.
        if (hashes.length === 0) return next();
        if (!presentedKey) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        const presented = Buffer.from(sha256Hex(presentedKey), 'hex');
        const matched = getExpectedHashes().some((expectedHash) => {
            if (!expectedHash || !SHA256_HEX.test(expectedHash)) return false;
            return crypto.timingSafeEqual(presented, Buffer.from(expectedHash, 'hex'));
        });
        if (!matched) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        return next();
    };
}
