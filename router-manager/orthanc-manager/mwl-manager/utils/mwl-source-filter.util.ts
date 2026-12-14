/**
 * @file  [mwl-source-filter.util.ts]
 * @description Decides which worklist sources are turned into MWL (.wl) files.
 * @author Quest-Global
 */

import { ENVIRONMENT } from '../../../configuration-manager';

/**
 * Sources whose worklists become MWL files.
 *
 * This used to be the single `REPORT_DEFAULT_SOURCE`, so a site running two order
 * sources (e.g. an HL7 RIS and a polled vendor) could only ever produce worklists
 * for one of them — the other was silently skipped. `MWL_SOURCES` supersedes it and
 * falls back to the old value, so existing deployments behave exactly as before.
 *
 * It lives here rather than in a queue so the check has one home. Only the Spark fetch
 * path writes .wl files (WorklistDataQueue); vendor orders reach the modality through it.
 */
export function getAllowedSources(): string[] {
    const configured = (ENVIRONMENT.MWL_SOURCES ?? []).map((source) => String(source ?? '').trim()).filter(Boolean);

    return configured.length ? configured : ([ENVIRONMENT.REPORT_DEFAULT_SOURCE].filter(Boolean) as string[]);
}

/** Deny by default: only sources explicitly listed in MWL_SOURCES pass. No wildcard. */
export function isSourceAllowed(source: string | undefined): boolean {
    return Boolean(source) && getAllowedSources().includes(source as string);
}
