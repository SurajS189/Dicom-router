/**
 * @file  vendor-api-processing.service.ts
 * @description Delivers a finished report back to a third-party REST vendor.
 *
 * Shared work (key recovery, version selection, S3 download, base64) happens ONCE;
 * only the request body is vendor-specific, via `VendorDefinition.buildReportUpload`.
 */

import { ReportResponseItem } from '../../../models-manager/report-payload.modal';
import { ConfigurationDestination, ConfigurationSource, VendorApiDestination, VendorApiSource } from '../../../models-manager/configuration-service.model';
import { VendorApiConnection } from '../../../models-manager/vendor-api.model';
import { ReportClient, WorklistClient } from '../../../api-manager';
import { attachmentsAsBinary } from '../../../utilities/report-util';
import { VisitRepository, WorklistRepository } from '../../../db-manager/repository';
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

    // The report payload carries no vendor key, so recover it from the router-local
    // worklist row we wrote at ingest.
    const local = await WorklistRepository.getByInnovxcareId(payload.id ?? '');
    const externalId: string | undefined = local?.external_id;
    if (!externalId) {
        loggerService.warn(`VENDOR-API: no local external_id for report ${payload.id} — skipping`);
        return { sentTo: [] };
    }

    // tb_worklist.visit_id holds the BACKEND's own visit id, not the vendor's — recover
    // the vendor's visit id (e.g. Labmat's visitId) via tb_visit.external_id. Best-effort:
    // a vendor that doesn't need visitId (ITDose) never looks at this field.
    const visit = local?.visit_id ? await VisitRepository.getByInnovxcareId(local.visit_id) : null;
    const visitId: string | undefined = visit?.external_id ?? undefined;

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

    // NOTE: the signed URL embeds short-lived AWS query credentials — useful for
    // debugging, but do not copy it into tickets or share it.
    loggerService.info(`VENDOR-API [R2/5] KEY      external_id=${externalId} (recovered from local tb_worklist)`);
    loggerService.info(`VENDOR-API [R3/5] S3 URL   ${urls.pdfDownloadUrl}`);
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

        // Prefer destination connection settings (used by vendors such as Labmat).
        // Otherwise preserve the existing polled-source behavior (used by ITDose).
        const vendorSource: VendorApiSource | undefined = sources.find((s) => s.VENDOR.toUpperCase() === dest.VENDOR.toUpperCase());
        const conn: VendorApiConnection | undefined = dest.BASE_URL
            ? {
                VENDOR: dest.VENDOR,
                BASE_URL: dest.BASE_URL,
                AUTH: dest.AUTH,
                BODY_FORMAT: dest.BODY_FORMAT,
                SIGNING_SECRET: dest.SIGNING_SECRET,
            }
            : (() => {
                const source: VendorApiSource | undefined = sources.find((s) => s.VENDOR.toUpperCase() === dest.VENDOR.toUpperCase());
                if (!source) return undefined;

                // Existing VendorApiSource vendors historically use bearer + form.
                // Keep those defaults so ITDose behavior does not change.
                return {
                    VENDOR: source.VENDOR,
                    BASE_URL: source.BASE_URL,
                    AUTH: 'bearer' as const,
                    BODY_FORMAT: 'form' as const,
                    LOGIN_PATH: source.LOGIN_PATH,
                    USERNAME: source.USERNAME,
                    PASSWORD: source.PASSWORD,
                    CLIENT: source.CLIENT,
                    STATIC_TOKEN: source.STATIC_TOKEN,
                };
            })();

        if (!vendor || !conn) {
            loggerService.error(`VENDOR-API: destination ${dest.DEST_ID} names vendor '${dest.VENDOR}' with no ${vendor ? 'configured connection' : 'registered adapter'} — skipping`);
            continue;
        }

        const alreadyDelivered = priorDeliveries.find((record) => record.action === DELIVERY_ACTION.DELIVERED && record.destinationId === dest.DEST_ID && record.reportVersionId === chosen?.id);

        if (alreadyDelivered) {
            loggerService.info(`VENDOR-API: ${externalId} version ${chosen?.versionNumber ?? '?'} already delivered to ${dest.DEST_ID} at ${alreadyDelivered.createdAt} — skipping re-upload`);
            sentTo.push(dest.DEST_ID);
            continue;
        }

        // Extra correlation/context fields are available to vendor adapters.
        const fields = vendor.buildReportUpload({
            externalId,
            pdf: bytes,
            pdfBase64,
            worklistId: payload.id ?? undefined,
            pdfDownloadUrl: urls.pdfDownloadUrl ?? undefined,
            patientId: payload.patientId ?? undefined,
            visitId,
            studyUUID: payload.studyUUID ?? undefined,
            generatedAt: chosen?.updatedAt ?? undefined,
        });

        const target = `${conn.BASE_URL}${dest.UPLOAD_PATH}`;
        loggerService.info(`VENDOR-API: uploading ${externalId} to ${target} (dest=${dest.DEST_ID})`);

        // Supports nested JSON values in addition to strings.
        const bodyPreview = Object.fromEntries(
            Object.entries(fields).map(([key, value]) => {
                const text = typeof value === 'string' ? value : JSON.stringify(value ?? '');
                return [key, text.length > 120 ? `${text.slice(0, 120)}… (${text.length} chars)` : text];
            }),
        );
        loggerService.info(`VENDOR-API: POST body -> ${JSON.stringify(bodyPreview)}`);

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
            await withRetry(async() => uploadReport(conn, vendorSource, dest.UPLOAD_PATH, fields), 'vendor-api-report-upload');
        } catch (error) {
            await recordDeliveryAttempt({
                ...auditBase,
                status: 'FAILED',
                errorMessage: String((error as Error)?.message ?? error).slice(0, CONSTANT.REPORT_DELIVERY.MAX_TEXT_LENGTH),
                deliveredAt: new Date().toISOString(),
            });
            throw error;
        }

        await recordDeliveryAttempt({
            ...auditBase,
            status: 'SUCCESS',
            deliveredAt: new Date().toISOString(),
        });

        loggerService.info(`VENDOR-API: ✅ DELIVERED ${externalId} to ${dest.DEST_ID}`);
        sentTo.push(dest.DEST_ID);
    }

    return { sentTo };
}
