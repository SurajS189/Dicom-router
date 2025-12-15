import axios from 'axios';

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
    if (fileName.endsWith('.html') || fileName.endsWith('.htm')) return 'text/html';
    return 'application/octet-stream';
}

async function downloadAsBase64(url: string): Promise<string> {
    const response = await axios.get(url, { responseType: 'arraybuffer' });
    return Buffer.from(response.data).toString('base64');
}
