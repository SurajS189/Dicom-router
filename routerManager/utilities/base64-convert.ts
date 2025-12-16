import axios from 'axios';
import { withRetry } from './retry-util';

export async function convertAttachmentsToBase64(fileName: string, url: string) {
    const contentType = resolveContentType(fileName);
    const data = await downloadAsBase64(url);

    return {
        contentType,
        title: fileName,
        base64data: data,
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

async function downloadAsBase64(url: string): Promise<string> {
    return withRetry(
        async() => {
            const response = await axios.get(url, {
                responseType: 'arraybuffer',
            });

            return Buffer.from(response.data).toString('base64');
        },
        'downloadAsBase64'
    );
}
