/**
 * @file  report-util.ts
 * @description Utility functions for report handling.
 * @author Quest-Global
 */

import axios from 'axios';
import { withRetry } from './retry-util';

export function formatForApi(date: string): string {
    return date.replace('T', ' ').replace('Z', '');
}

export async function convertAttachmentsToBase64(fileName: string, url: string) {
    const contentType = resolveContentType(fileName);
    const data = await downloadFile(url);
    const base64data = Buffer.from(data).toString('base64');

    return {
        contentType,
        title: fileName,
        base64data,
    };
}

export async function attachmentsAsBinary(fileName: string, url: string) {
    const contentType = resolveContentType(fileName);
    const data = await downloadFile(url);

    if (contentType === 'text/html') {
        return {
            contentType,
            title: fileName,
            text: Buffer.from(data).toString('utf-8'),
        };
    }

    return {
        contentType,
        title: fileName,
        binary: new Uint8Array(data),
    };
}

function resolveContentType(fileName: string): string {
    if (fileName.endsWith('.pdf')) return 'application/pdf';

    // HTML content stored as .txt
    if (fileName.endsWith('.txt') || fileName.endsWith('.html') || fileName.endsWith('.htm')) {
        return 'text/html';
    }

    return 'application/octet-stream';
}

async function downloadFile(url: string): Promise<ArrayBuffer> {
    return withRetry(async () => {
        const response = await axios.get(url, {
            responseType: 'arraybuffer',
        });

        return response.data;
    }, 'downloadFile');
}
