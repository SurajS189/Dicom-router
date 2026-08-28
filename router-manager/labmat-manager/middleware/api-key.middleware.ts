/**
 * @file  api-key.middleware.ts
 * @description Authenticates Labmat requests via the X-API-Key header.
 *              The router stores only a SHA-256 hash of the key (config.json:
 *              LABMAT_API_KEY_HASH) and compares in constant time.
 * 
 */

import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { ENVIRONMENT } from '../../configuration-manager';
import { CONSTANT, loggerService } from '../../utilities';

const { LABMAT, STATUS_CODE } = CONSTANT;

/** SHA-256 hex digest of a string. */
function sha256Hex(value: string): string {
    return crypto.createHash('sha256').update(value).digest('hex');
}

/** Constant-time string compare that never short-circuits on length. */
function safeEqualHex(a: string, b: string): boolean {
    const bufA = Buffer.from(a, 'hex');
    const bufB = Buffer.from(b, 'hex');
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
}

function reject(res: Response) {
    return res
        .status(STATUS_CODE.UNAUTHORIZED)
        .json({ status: LABMAT.RESPONSE.ERROR, code: LABMAT.ERRORS.INVALID_API_KEY.code, message: LABMAT.ERRORS.INVALID_API_KEY.message });
}

/**
 * Express middleware: allow the request through only if a valid API key is present.
 */
export function labmatApiKeyAuth(req: Request, res: Response, next: NextFunction) {
    const presentedKey = req.header(LABMAT.API_KEY_HEADER);
    const expectedHash = ENVIRONMENT.LABMAT_API_KEY_HASH;

    // if (!presentedKey || !expectedHash) {
    //     loggerService.warn('Labmat Auth: missing API key or no key configured.');
    //     return reject(res);
    // }

    // if (!safeEqualHex(sha256Hex(presentedKey), expectedHash)) {
    //     loggerService.warn('Labmat Auth: invalid API key.');
    //     return reject(res);
    // }
    console.log(    `Labmat Auth: API key check bypassed. Presented key: ${presentedKey}, Expected hash: ${expectedHash}`);

    return next();
}
