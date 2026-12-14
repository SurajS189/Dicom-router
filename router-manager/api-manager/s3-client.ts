/**
 * @file  s3-client.ts
 * @description Utilities like API wrappers for s3 APIs.
 * @author Quest-Global
 */

import axios from 'axios';
import fs from 'fs';
import https from 'https';
import tls from 'tls';
import { ENVIRONMENT } from '../configuration-manager';
import { axiosInstance, CONSTANT, loggerService, withRetry } from '../utilities';
import { inspect } from 'util';

const API_BASE = ENVIRONMENT.SERVER_API_URL || CONSTANT.SERVER_API_URL;

/**
 * Agent for signed-URL uploads. Public roots are always kept. If UPLOAD_CA_FILE is set, its CA is added
 * for uploads only (a TLS-inspecting proxy). A missing or unreadable file throws, so it is not retried silently.
 */
function uploadHttpsAgent(caFile: string): https.Agent | undefined {
    if (!caFile) return undefined;
    return new https.Agent({ ca: [...tls.rootCertificates, fs.readFileSync(caFile, 'utf8')] });
}

export class S3Client {
    /**
     * Request pre-signed upload URLs for a given study and its associated series.
     * Validates inputs and retries the request on failure using `withRetry`.
     *
     * @param studyNumber - The identifier for the study (must be a non-empty string)
     * @param series - An array of series identifiers (must be non-empty strings)
     * @returns The API response data containing the pre-signed upload URLs
     */
    static async getUploadUrls(studyNumber: string, series: string[]) {
        if (typeof studyNumber !== 'string' || studyNumber.trim() === '') {
            throw new Error('Invalid studyNumber: must be a non-empty string.');
        }

        const trimmedStudyNumber = encodeURIComponent(studyNumber.trim());

        if (!Array.isArray(series) || series.some(s => typeof s !== 'string' || s.trim() === '')) {
            throw new Error('Invalid series: must be an array of non-empty strings.');
        }

        try {
            return await withRetry(async() => {
                const response = await axiosInstance.post(`${API_BASE}/study/${trimmedStudyNumber}/upload`,
                    { studyNumber: trimmedStudyNumber, series },
                );

                return response.data;
            }, 'getUploadUrls');
        } catch (error) {
            loggerService.error(`S3Client: getUploadUrls, Failed to get upload URLs: ${inspect(error)}`);
            throw error;
        }
    }

    /**
     * Upload a ZIP file buffer to a pre-signed S3 URL.
     * Certificates are verified against the system trust store (R-07, R1-5814). A certificate error fails the upload.
     * Retries the upload on failure using `withRetry`.
     *
     * @param signedUrl - The pre-signed S3 URL to upload to (must be a non-empty string)
     * @param fileBuffer - The file content to upload (must be a non-empty Buffer)
     * @returns `true` if the upload succeeded with a 200 OK response, otherwise `false`
     */
    static async uploadToSignedUrl(signedUrl: string, fileBuffer: Buffer, caFile: string = ENVIRONMENT.UPLOAD_CA_FILE ?? '') {
        if (typeof signedUrl !== 'string' || signedUrl.trim() === '') {
            throw new Error('Invalid signedUrl: must be a non-empty string.');
        }
        // R-07: https only, so the certificate check cannot be skipped by an http:// URL.
        if (!signedUrl.startsWith('https://')) {
            throw new Error('Invalid signedUrl: must be an https:// URL.');
        }

        if (!(fileBuffer instanceof Buffer) || fileBuffer.length === 0) {
            throw new Error('Invalid fileBuffer: must be a non-empty Buffer.');
        }

        const httpsAgent = uploadHttpsAgent(caFile);

        try {
            return await withRetry(async() => {
                const response = await axios.put(signedUrl, fileBuffer, {
                    headers: {
                        'Content-Type': CONSTANT.S3MANAGE.CONTENT_TYPE_ZIP,
                        'Content-Length': fileBuffer.length
                    },
                    maxBodyLength: Infinity,
                    maxContentLength: Infinity,
                    httpsAgent,
                });

                return response.status >= CONSTANT.STATUS_CODE.SUCCESS && response.status < CONSTANT.STATUS_CODE.MULTIPLE_CHOICES;
            }, 'uploadToSignedUrl');
        } catch (error) {
            // TLS certificate failures: tell the operator what to do (R1-5814). Node's TLS error codes all mention CERT or ISSUER.
            const code = String((error as { code?: string }).code ?? '');
            if (/CERT|SELF_SIGNED|UNABLE_TO_(VERIFY|GET_ISSUER)/.test(code)) {
                loggerService.error(`S3Client: uploadToSignedUrl, certificate of the upload host is not trusted (${code}). The network may inspect HTTPS; set UPLOAD_CA_FILE to the proxy CA.`);
            }
            loggerService.error(`S3Client: uploadToSignedUrl, S3 signed upload failed: ${inspect(error)}`);
            throw error;
        }
    }
}

