/**
 * @file  vendor-api.model.ts
 * @description Shared shapes for third-party REST vendors we poll for orders.
 */

/**
 * Response envelope. Every vendor seen so far wraps its payload as
 * `{ status, message, Data: [...] }` and signals BUSINESS failures with
 * `status: false` while still returning HTTP 200 — so callers must check
 * `status`, not just the HTTP code.
 */
export type VendorApiEnvelope<T> = {
    status?: boolean;
    message?: string;
    // Some vendors use `Data`, some use `data`, some use both. The mapper narrows this.
    Data?: T[];
    data?: T | T[] | string;
};

/** A raw worklist row. Fields differ per vendor, so the mapper narrows this. */
export type VendorApiRow = Record<string, unknown>;

/** Resolved credentials/endpoints for one vendor, derived from VendorApiSource. */
export type VendorApiToken = {
    token: string;
    /** Epoch ms after which the token must be refreshed. */
    expiresAtMs: number;
};

/** What the report-out adapter needs in order to build a vendor-specific upload. */
export type VendorReportUpload = {
    /** The vendor's own study/order id, recovered from tb_worklist.external_id. */
    externalId: string;
    /** Report PDF bytes. */
    pdf: Buffer;
    /** Same bytes base64-encoded — most vendors want this. */
    pdfBase64: string;
    /** Backend worklist id, for logging/correlation only. */
    worklistId?: string;
};
