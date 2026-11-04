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
import { uploadBinaryReport, uploadReport } from '../../../vendor-api-manager/vendor-api-client';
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

    // 'binary' vendors (Labmat) receive the version's Word file, not the PDF. It is fetched once
    // here; a missing or failed file fails only those destinations (recorded FAILED below).
    let docxBytes: Buffer | undefined;
    if (vendorDests.some((d) => d.BODY_FORMAT === 'binary')) {
        if (!urls.docxDownloadUrl) {
            loggerService.warn(`VENDOR-API: version ${chosen?.versionNumber ?? '?'} of ${payload.id} has no Word file — binary destinations will be marked FAILED`);
        } else {
            const docx = await attachmentsAsBinary(urls.docxLocation ?? 'report.docx', urls.docxDownloadUrl).catch((error) => {
                loggerService.warn(`VENDOR-API: Word file download failed for ${payload.id}: ${(error as Error).message}`);
                return undefined;
            });
            if (docx?.binary?.length) docxBytes = Buffer.from(docx.binary);
        }
        if (docxBytes) loggerService.info(`VENDOR-API [R3/5] DOCX     version=${chosen?.versionNumber ?? '?'} bytes=${docxBytes.length}`);
    }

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
                TOKEN: dest.TOKEN,
            }
            // Existing polled vendors (ITDose) historically use bearer + multipart.
            // Keep those defaults explicit so their behaviour does not change.
            : vendorSource && {
                VENDOR: vendorSource.VENDOR,
                BASE_URL: vendorSource.BASE_URL,
                AUTH: 'bearer' as const,
                BODY_FORMAT: 'form' as const,
                LOGIN_PATH: vendorSource.LOGIN_PATH,
                USERNAME: vendorSource.USERNAME,
                PASSWORD: vendorSource.PASSWORD,
                CLIENT: vendorSource.CLIENT,
                STATIC_TOKEN: vendorSource.STATIC_TOKEN,
            } || undefined;

        if (!vendor || !conn) {
            loggerService.error(`VENDOR-API: destination ${dest.DEST_ID} names vendor '${dest.VENDOR}' with no ${vendor ? 'configured connection' : 'registered adapter'} — skipping`);
            continue;
        }

        const alreadyDelivered = priorDeliveries.find((record) => record.action === DELIVERY_ACTION.DELIVERED && record.destinationId === dest.DEST_ID && record.reportVersionId === chosen?.id);

        if (alreadyDelivered) {
            loggerService.info(`VENDOR-API [R4/5] ⏭ SKIP   ${externalId} version ${chosen?.versionNumber ?? '?'} already delivered to ${dest.DEST_ID} at ${alreadyDelivered.createdAt}`);
            // Still counts as delivered, otherwise transfer_status would flip to FAILED
            // for a report the vendor already has.
            sentTo.push(dest.DEST_ID);
            continue;
        }

        // Extra correlation/context fields are available to vendor adapters. ITDose reads
        // only externalId + pdfBase64; Labmat needs the URL, ids and generatedAt.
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
            studyDescription: local?.study_description ?? undefined,
        });

        // `conn` — not the polled source — because a push-only destination (Labmat)
        // carries its own BASE_URL and has no VendorApiSource.
        const target = `${conn.BASE_URL}${dest.UPLOAD_PATH}`;
        loggerService.info(`VENDOR-API [R4/5] UPLOAD   POST ${target} (dest=${dest.DEST_ID})`);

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
            payloadBytes: (conn.BODY_FORMAT === 'binary' ? docxBytes : bytes)?.length ?? 0,
        };

        try {
            // 'binary' vendors (Labmat) take the Word file as the raw request body and the
            // builder's fields as query parameters; every other vendor keeps its own shape.
            const outbound = conn.BODY_FORMAT === 'binary' ? docxBytes : bytes;
            if (!outbound) throw new Error('no Word (DOCX) file for this report version');
            await withRetry(async() => (conn.BODY_FORMAT === 'binary' ? uploadBinaryReport(conn, dest.UPLOAD_PATH, fields as Record<string, string | undefined>, outbound) : uploadReport(conn, vendorSource, dest.UPLOAD_PATH, fields)), 'vendor-api-report-upload');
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

        await recordDeliveryAttempt({
            ...auditBase,
            status: 'SUCCESS',
            deliveredAt: new Date().toISOString(),
        });

        loggerService.info(`VENDOR-API [R5/5] ✅ SENT   ${externalId} accepted by vendor (dest=${dest.DEST_ID})`);
        sentTo.push(dest.DEST_ID);
    }

    return { sentTo };
}
