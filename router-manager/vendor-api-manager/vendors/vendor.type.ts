/* eslint-disable no-unused-vars -- parameter names in these type signatures are
   documentation, not bindings; the base rule cannot tell the difference. */
/**
 * @file  vendor.type.ts
 * @description The contract a REST vendor must implement.
 *
 * ADDING A NEW VENDOR = one file implementing this, plus one line in `index.ts`.
 * Nothing else in the router changes.
 */

import { ServiceRequestModel } from '../../models-manager';
import { VendorApiRow, VendorReportUpload } from '../../models-manager/vendor-api.model';

export type VendorMapContext = {
    /** UNIQUE_SOURCE_ID — becomes worklist.source, must match the configured source. */
    source: string;
    /**
     * The vendor modality label for this row, e.g. 'MRI'.
     *
     * Optional because orders are fetched for ALL modalities in one call, so the
     * request no longer identifies a single modality — the row itself carries it
     * (see `rowModality`). This is only a fallback for a row that does not.
     */
    modalityName?: string;
    /** Router site name used when a vendor row has no Institution Name. */
    siteName?: string;
};

export type VendorDefinition = {
    /** Vendor key, matching `VendorApiSource.VENDOR`. */
    key: string;

    /**
     * The vendor's own unique STUDY id for a row. Becomes `worklist.external_id`,
     * which is how report-out later recovers the key. Return undefined to skip the row.
     */
    studyKey: (row: VendorApiRow) => string | undefined;

    /**
     * The vendor's modality label for a row, e.g. 'MRI'.
     *
     * Used for the per-modality count logged after a combined fetch — with one call
     * covering every modality, that breakdown is the ONLY way to notice that a
     * configured modality has stopped returning rows.
     */
    rowModality?: (row: VendorApiRow) => string | undefined;

    /** Translate one raw row into the router's canonical order shape. */
    mapRow: (row: VendorApiRow, ctx: VendorMapContext) => ServiceRequestModel | null;

    /**
     * Build the report-upload fields for this vendor. Form/JSON vendors send them as the body;
     * a 'binary' vendor (Labmat) sends them as query parameters and the report as the raw body.
     */
    buildReportUpload: (input: VendorReportUpload) => Record<string, unknown>;
};
