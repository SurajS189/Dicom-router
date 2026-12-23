/**
 * @file  unwrap-response.ts
 * @description Single place that reads a backend response body. The backend answers
 *              either `{ data: X }` or a bare `X`; unwrap exactly once. Arrays are bare lists.
 */

export function unwrapResponseBody<T = any>(body: any): T {
    if (body && typeof body === 'object' && !Array.isArray(body) && 'data' in body) {
        return body.data as T;
    }
    return body as T;
}
