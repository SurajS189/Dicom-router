/**
 * @file  s3-client.ts
 * @description Utilities like API wrappers for s3 APIs.
 * @author Quest-Global  
 */

import axios from 'axios';
import https from 'https';
import { ENVIRONMENT } from '../configurationManager';
import { CONSTANT, retry } from '../utilities';
import { AuthClient } from './auth-client';

const API_BASE = ENVIRONMENT.SERVER_API_URL || CONSTANT.SERVER_API_URL;

export class S3Client {
    static async getUploadUrls(studyNumber: string, series: string[]) {
        if (typeof studyNumber !== 'string' || studyNumber.trim() === '') {
            throw new Error('Invalid studyNumber: must be a non-empty string.');
        }

        if (!Array.isArray(series) || series.some(s => typeof s !== 'string' || s.trim() === '')) {
            throw new Error('Invalid series: must be an array of non-empty strings.');
        }
        
        const token = await AuthClient.getToken();

        try {
            return await retry(async () => {
                const response = await axios.post(`${API_BASE}/study/${studyNumber}/upload`,
                    { studyNumber, series },
                    { headers: { Authorization: `Bearer ${token}` } }
                );

                return response.data;
            });
        } catch (error) {
            console.error('Failed to get upload URLs: ', error);
            throw error;
        }
    }

    static async uploadToSignedUrl(signedUrl: string, fileBuffer: Buffer) {
        if (typeof signedUrl !== 'string' || signedUrl.trim() === '') {
            throw new Error('Invalid signedUrl: must be a non-empty string.');
        }

        if (!(fileBuffer instanceof Buffer) || fileBuffer.length === 0) {
            throw new Error('Invalid fileBuffer: must be a non-empty Buffer.');
        }

        try {
            return await retry(async () => {
                const httpsAgent = new https.Agent({
                    rejectUnauthorized: false,
                });
                const response = await axios.put(signedUrl, fileBuffer, {
                    headers: {
                        "Content-Type": "application/zip",
                        'Content-Length': fileBuffer.length
                    },
                    maxBodyLength: Infinity,
                    maxContentLength: Infinity,
                    httpsAgent,
                });

                return response.status === CONSTANT.STATUS_CODE.SUCCESS;
            });
        } catch (error) {
            console.error('S3 signed upload failed: ', error);
            throw error;
        }
    }
}

