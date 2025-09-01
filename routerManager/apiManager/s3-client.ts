/**
 * @file  s3-client.ts
 * @description Utilities like API wrappers for s3 APIs.
 * @author Quest-Global  
 */

import axios from 'axios';
import https from 'https';
import { ENVIRONMENT } from '../configurationManager';
import { CONSTANT } from '../utilities';
import { AuthClient } from './auth-client';

const API_BASE = ENVIRONMENT.SERVER_API_URL || CONSTANT.SERVER_API_URL;

export class S3Client {
    static async getUploadUrls(studyNumber: string, series: string[]) {
        const token = await AuthClient.getToken();

        const response = await axios.post(`${API_BASE}/study/${studyNumber}/upload`,
            { studyNumber, series },
            { headers: { Authorization: `Bearer ${token}` }, }
        );

        return response.data;
    }

    static async uploadToSignedUrl(signedUrl: string, fileBuffer: Buffer) {
        try {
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
        } catch (error) {
            console.error('S3 signed upload failed: ', error);
            throw error;
        }
    }
}

