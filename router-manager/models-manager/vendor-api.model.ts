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
    externalId: string; // Labmat: the accession number
    /** Report PDF bytes. */
    pdf: Buffer;
    /** Same bytes base64-encoded — most vendors want this. */
    pdfBase64: string;
    /** Backend worklist id, for logging/correlation only. */
    worklistId?: string;
    /** NEW — presigned S3 link, for vendors that want a URL instead of bytes. */
    pdfDownloadUrl?: string;
    /** NEW — correlation fields Labmat's callback contract includes. */
    patientId?: string;
    /** NEW — Labmat's own visit id (tb_visit.external_id), required by their webhook contract. */
    visitId?: string;
    studyUUID?: string;
    generatedAt?: string;
    /** Study description from the local worklist row (Labmat: saved as CommentName). */
    studyDescription?: string;
};

export type VendorApiConnection = {
    VENDOR: string;
    BASE_URL: string;
    AUTH?: 'bearer' | 'none';
    BODY_FORMAT?: 'form' | 'binary';
    /** API token, sent as the `token` query parameter. Used by 'binary' vendors (Labmat). */
    TOKEN?: string;
    LOGIN_PATH?: string;
    USERNAME?: string;
    PASSWORD?: string;
    CLIENT?: string;
    STATIC_TOKEN?: string;
    WORKLIST_PATH?: string;
};
