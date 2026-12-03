import axios from 'axios';

/** Keep authentication headers, URLs and Axios request objects out of logs. */
export function orthancErrorSummary(error: unknown): string {
    if (axios.isAxiosError(error)) {
        const status = error.response?.status;
        if (status) return `HTTP ${status}`;
        return error.code ? `request failed (${error.code})` : 'request failed';
    }
    return error instanceof Error ? error.name : 'unknown error';
}
