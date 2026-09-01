/**
 * @file  vendor-api-processing.service.ts
 * @description Delivers a finished report back to a third-party REST vendor.
 *
 * Shared work (key recovery, version selection, S3 download, base64) happens ONCE;
 * only the request body is vendor-specific, via `VendorDefinition.buildReportUpload`.
 */

import { ReportResponseItem } from '../../../models-manager/report-payload.modal';
import { ConfigurationDestination, ConfigurationSource, VendorApiDestination, VendorApiSource } from '../../../models-manager/configuration-service.model';
import { ReportClient, WorklistClient } from '../../../api-manager';
import { attachmentsAsBinary } from '../../../utilities/report-util';
import { WorklistRepository } from '../../../db-manager/repository';
import { getVendorApiSources } from '../../../vendor-api-manager/services/vendor-order.service';
import { uploadReport } from '../../../vendor-api-manager/vendor-api-client';
import { getVendor } from '../../../vendor-api-manager/vendors';
import { CONSTANT, loggerService, withRetry } from '../../../utilities';
import { recordDeliveryAttempt } from '../../queues/report-delivery.queue';
import { DELIVERY_ACTION, ReportDeliveryRecord } from '../../../models-manager/report-delivery.model';

export async function processVendorApiReport(payload: ReportResponseItem, _source: ConfigurationSource, destination: ConfigurationDestination[]): Promise<{ sentTo: string[] } | null> {
    const vendorDests = destination?.filter((d): d is VendorApiDestination => d.TYPE === 'VENDOR_API');
    if (!vendorDests?.length) return null;

    loggerService.info(`VENDOR-API [R1/5] REPORT   id=${payload.id} source=${payload.source} -> ${vendorDests.length} destination(s)`);

    // Recover the vendor's own study id. Prefer the router-local row (authoritative, and
    // present for orders ingested before the backend persisted external_id), then fall
    // back to the value the backend now stores.
    //
    // The fallback matters: local SQLite is unbacked, so without it a reinstall or disk
    // loss would make every previously ingested study permanently undeliverable.
    const local = await WorklistRepository.getByInnovxcareId(payload.id ?? '');
    const externalId: string | undefined = local?.external_id ?? payload.externalId ?? undefined;
    if (!externalId) {
        loggerService.warn(`VENDOR-API: no external_id for report ${payload.id} (checked local tb_worklist and the report payload) — skipping`);
        return { sentTo: [] };
    }
    const keySource = local?.external_id ? 'local tb_worklist' : 'backend payload — local row missing';
    if (!local?.external_id) {
        loggerService.warn(`VENDOR-API: no local row for ${payload.id}; using the backend's external_id. Local SQLite may have been reset.`);
    }

    // A version is not guaranteed to have a PDF (verified in production), and the
    // payload does not say which do — so try newest first until one resolves.
    const versions = [...(payload.reports?.[0]?.versions ?? [])].filter((v) => v?.id).sort((a, b) => Number(b?.versionNumber ?? 0) - Number(a?.versionNumber ?? 0));
    if (!versions.length) {
        loggerService.warn(`VENDOR-API: no report version for ${payload.id}`);
        return { sentTo: [] };
    }

    let urls;
    let chosen: (typeof versions)[number] | undefined;
    for (const candidate of versions) {
        const candidateUrls = await ReportClient.getDownloadUrlsByVersion(candidate.id as string);
        if (candidateUrls?.pdfDownloadUrl) {
            urls = candidateUrls;
            chosen = candidate;
            break;
        }
        loggerService.warn(`VENDOR-API: version ${candidate.versionNumber ?? '?'} has no PDF — trying older version`);
    }
    if (!urls?.pdfDownloadUrl) {
        loggerService.warn(`VENDOR-API: no downloadable PDF on any of ${versions.length} version(s) for ${payload.id}`);
        return { sentTo: [] };
    }

    // Log the S3 OBJECT KEY, never the signed URL: the signed URL embeds short-lived AWS
    // credentials that grant anyone holding it access to the patient's report, and router
    // logs are written to disk and retained for days.
    loggerService.info(`VENDOR-API [R2/5] KEY      external_id=${externalId} (${keySource})`);
    loggerService.info(`VENDOR-API [R3/5] S3 KEY   ${urls.pdfLocation ?? '(unknown)'}`);
    const pdf = await attachmentsAsBinary(urls.pdfLocation, urls.pdfDownloadUrl);
    if (!pdf?.binary) {
        loggerService.warn(`VENDOR-API: empty PDF for ${payload.id}`);
        return { sentTo: [] };
    }
    const bytes = Buffer.from(pdf.binary);
    const pdfBase64 = bytes.toString('base64');
    loggerService.info(`VENDOR-API [R3/5] PDF      version=${chosen?.versionNumber ?? '?'} bytes=${bytes.length} base64=${pdfBase64.length} head=${pdfBase64.slice(0, 8)}`);

    const sources = getVendorApiSources();

    // What has already been delivered for this worklist? Fetched ONCE, then consulted
    // per destination. A lookup failure must not block delivery — see below.
    let priorDeliveries: ReportDeliveryRecord[] = [];
    try {
        priorDeliveries = await WorklistClient.getReportDeliveries(payload.id ?? '');
    } catch (error) {
        // Deliberately non-fatal. If the audit store is unreachable we would rather
        // risk re-sending a report than silently fail to deliver one.
        loggerService.warn(`VENDOR-API: could not read delivery history for ${payload.id}; proceeding without duplicate check: ${(error as Error)?.message}`);
    }

    const sentTo: string[] = [];

    for (const dest of vendorDests) {
        const vendor = getVendor(dest.VENDOR);
        // Credentials and the token cache live on the SOURCE, so the destination only
        // has to name the same vendor.
        const vendorSource: VendorApiSource | undefined = sources.find((s) => s.VENDOR.toUpperCase() === dest.VENDOR.toUpperCase());
        if (!vendor || !vendorSource) {
            loggerService.error(`VENDOR-API: destination ${dest.DEST_ID} names vendor '${dest.VENDOR}' with no ${vendor ? 'configured source' : 'registered adapter'} — skipping`);
            continue;
        }

        // Duplicate guard, keyed on VERSION as well as destination: re-sending the same
        // version is a duplicate, but a NEW version is a revised report that must go out.
        const alreadyDelivered = priorDeliveries.find(
            (record) => record.action === DELIVERY_ACTION.DELIVERED && record.destinationId === dest.DEST_ID && record.reportVersionId === chosen?.id,
        );
        if (alreadyDelivered) {
            loggerService.info(`VENDOR-API [R4/5] ⏭ SKIP   ${externalId} version ${chosen?.versionNumber ?? '?'} already delivered to ${dest.DEST_ID} at ${alreadyDelivered.createdAt}`);
            // Still counts as delivered, otherwise transfer_status would flip to FAILED
            // for a report the vendor already has.
            sentTo.push(dest.DEST_ID);
            continue;
        }

        const fields = vendor.buildReportUpload({ externalId, pdf: bytes, pdfBase64, worklistId: payload.id ?? undefined });
        const target = `${vendorSource.BASE_URL}${dest.UPLOAD_PATH}`;
        loggerService.info(`VENDOR-API [R4/5] UPLOAD   POST ${target} (dest=${dest.DEST_ID})`);

        // Log the exact body being POSTed. Long values (the base64 PDF is ~88 KB) are
        // previewed with their length instead of dumped, so the log stays readable.
        const bodyPreview = Object.fromEntries(
            Object.entries(fields).map(([key, value]) => {
                const text = value ?? '';
                return [key, text.length > 120 ? `${text.slice(0, 120)}… (${text.length} chars)` : text];
            }),
        );
        loggerService.info(`VENDOR-API: POST body -> ${JSON.stringify(bodyPreview)}`);

        // Shared audit fields for whichever outcome we end up recording.
        const auditBase = {
            worklistId: payload.id ?? '',
            externalId,
            reportVersionId: chosen?.id,
            source: payload.source ?? undefined,
            vendor: dest.VENDOR,
            destinationId: dest.DEST_ID,
            destinationType: 'VENDOR_API',
            destinationTarget: target,
            payloadBytes: bytes.length,
        };

        try {
            await withRetry(async() => uploadReport(vendorSource, dest.UPLOAD_PATH, fields), 'vendor-api-report-upload');
        } catch (error) {
            // Record the failure, then move on to the next destination — deliberately NOT
            // re-thrown.
            //
            // Throwing here aborts retrieve-reports.queue before it writes transfer_status,
            // and PersistentQueue then replays the WHOLE report item — so processHL7Report,
            // processFHIRReport and processDCMReport run again and re-send to THEIR targets
            // over a failure that was purely this vendor's. Every sibling processor catches
            // per-target for exactly that reason (see hl7-processing.service.ts).
            //
            // Leaving this destination out of `sentTo` is what marks the report FAILED, via
            // isFullyDelivered. The upload itself already had withRetry's attempts, so a
            // transient vendor blip is covered; a sustained outage ends as FAILED with a
            // FAILED audit row, which is the same contract every other destination has.
            const message = String((error as Error)?.message ?? error);
            await recordDeliveryAttempt({
                ...auditBase,
                status: 'FAILED',
                errorMessage: message.slice(0, CONSTANT.REPORT_DELIVERY.MAX_TEXT_LENGTH),
                deliveredAt: new Date().toISOString(),
            });
            loggerService.error(`VENDOR-API [R5/5] FAILED   ${externalId} rejected by ${dest.DEST_ID}: ${message}`);
            continue;
        }

        await recordDeliveryAttempt({ ...auditBase, status: 'SUCCESS', deliveredAt: new Date().toISOString() });

        loggerService.info(`VENDOR-API [R5/5] ✅ SENT   ${externalId} accepted by vendor (dest=${dest.DEST_ID})`);
        sentTo.push(dest.DEST_ID);
    }

    return { sentTo };
}
