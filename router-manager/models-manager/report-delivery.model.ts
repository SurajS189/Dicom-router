/**
 * @file  report-delivery.model.ts
 * @description One report-delivery attempt, recorded centrally for audit.
 */

export type ReportDeliveryModel = {
    /** Backend worklist id (tb_worklist.id). */
    worklistId: string;
    status: 'SUCCESS' | 'FAILED';
    /** The EXTERNAL system's own study id — what an auditor searches by. */
    externalId?: string;
    reportVersionId?: string;
    /** worklist.source, e.g. ITDOSE / RADIO / LABMAT. */
    source?: string;
    /** Vendor key when destinationType is VENDOR_API. */
    vendor?: string;
    destinationId?: string;
    destinationType?: string;
    /** URL or path the report was sent to. */
    destinationTarget?: string;
    attemptNo?: number;
    payloadBytes?: number;
    vendorResponse?: string;
    errorMessage?: string;
    deliveredAt?: string;
};

/** A delivery attempt as returned by the backend (camelCase). */
export type ReportDeliveryRecord = {
    id?: string;
    action?: string;
    worklistId?: string;
    externalId?: string;
    reportVersionId?: string;
    destinationId?: string;
    destinationType?: string;
    attemptNo?: number;
    createdAt?: string;
};

/** Backend action values written into tb_worklist_history. */
export const DELIVERY_ACTION = {
    DELIVERED: 'REPORT_DELIVERED',
    FAILED: 'REPORT_DELIVERY_FAILED',
} as const;
