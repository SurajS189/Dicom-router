import path from 'path';
import { ReportResponseItem } from '../../../models-manager/report-payload.modal';
import { ConfigurationDestination, ConfigurationSource, RadioSftpDestination } from '../../../models-manager/configuration-service.model';
import { ReportClient } from '../../../api-manager';
import { attachmentsAsBinary } from '../../../utilities/report-util';
import { atomicWrite } from '../../../utilities/file-util';
import { sftpUpload } from '../../../utilities/sftp-util';
import { WorklistRepository } from '../../../db-manager/repository';
import { markReportGenerated } from '../../../radio/radio-report-writer';
import { withRetry, loggerService } from '../../../utilities';

/**
 * Delivers a signed report back to the RIS device.
 *
 * Handles BOTH destination types in one pass — `RIS_SFTP` (preferred: encrypted, no SMB
 * mount) and `RIS_FILE` (local/mounted path, for a co-located box). They share the
 * expensive work (key recovery + S3 download), so keeping them in one processor avoids
 * fetching the same PDF twice when a site is configured with both.
 */
export async function processRISFileReport(payload: ReportResponseItem, _source: ConfigurationSource, destination: ConfigurationDestination[]): Promise<{ sentTo: string[] } | null> {
    const risDests = destination?.filter((d) => d.TYPE === 'RIS_FILE' || d.TYPE === 'RIS_SFTP');
    if (!risDests?.length ) return null;

    loggerService.info(`RIS-FILE: START report id=${payload.id} source=${payload.source} -> ${risDests.length} RIS dest(s)`);

    const local = await WorklistRepository.getByInnovxcareId(payload.id ?? '');
    const externalID: string | undefined = local?.external_id;
    if (!externalID || externalID.indexOf('-') < 0) {
        loggerService.warn(`RIS-FILE: no local mapping/external_id for report ${payload.id}; skipping`);
        return { sentTo: [] };
    }
    const dash = externalID.indexOf('-');
    const ptRegNo = externalID.slice(0, dash);
    const typeOfInvest = externalID.slice(dash + 1);
    // Newest version first — but a version is NOT guaranteed to have a PDF, and the
    // payload does not carry pdf_location, so we can only find out by asking. Verified
    // in prod data: report 21676c06 has versions 2-5 with no PDF and version 1 with one.
    // Blindly taking the newest (or versions[0]) can therefore select a PDF-less version
    // and silently deliver nothing, so fall through to older versions until one resolves.
    const versions = [...(payload.reports?.[0]?.versions ?? [])].filter((v) => v?.id).sort((a, b) => Number(b?.versionNumber ?? 0) - Number(a?.versionNumber ?? 0));
    if (!versions.length) {
        loggerService.warn(`RIS-FILE: no report version for ${payload.id}`);
        return { sentTo: [] };
    }
    loggerService.info(`RIS-FILE: keys Pt_RegNo=${ptRegNo} Type_of_Invest=${typeOfInvest}; ${versions.length} version(s) to try (newest first)`);

    let urls: Awaited<ReturnType<typeof ReportClient.getDownloadUrlsByVersion>> | undefined;
    let chosen: (typeof versions)[number] | undefined;
    for (const candidate of versions) {
        const candidateUrls = await ReportClient.getDownloadUrlsByVersion(candidate.id as string);
        if (candidateUrls?.pdfDownloadUrl) {
            urls = candidateUrls;
            chosen = candidate;
            break;
        }
        loggerService.warn(`RIS-FILE: version ${candidate.versionNumber ?? '?'} has no PDF (pdf_location=${candidateUrls?.pdfLocation ?? 'null'}) — trying older version`);
    }
    if (!urls?.pdfDownloadUrl) {
        loggerService.warn(`RIS-FILE: no downloadable PDF on any of ${versions.length} version(s) for ${payload.id} — nothing to fetch`);
        return { sentTo: [] };
    }
    loggerService.info(`RIS-FILE: selected version ${chosen?.versionNumber ?? '?'}; got signed S3 URL (pdf_location=${urls.pdfLocation}); downloading PDF...`);
    const pdf = await attachmentsAsBinary(urls.pdfLocation, urls.pdfDownloadUrl);
    if (!pdf?.binary) {
        loggerService.warn(`RIS-FILE: empty PDF for ${payload.id}`);
        return { sentTo: [] };
    }
    const bytes = Buffer.from(pdf.binary);
    loggerService.info(`RIS-FILE: ✅ PDF FETCHED FROM S3 — ${bytes.length} bytes for Pt_RegNo=${ptRegNo} Type_of_Invest=${typeOfInvest}`);

    // Vendor-mandated filename: `<Pt_RegNo>-i-<Type_of_Invest>.pdf`, FLAT in the month
    // folder (no per-patient subfolder). The literal `-i-` separator matters: both ids
    // are numeric, so `20260722164752-16.pdf` would be ambiguous to parse back.
    const fileName = `${ptRegNo}-i-${typeOfInvest}.pdf`;

    const sentTo: string[] = [];
    for (const dest of risDests) {
        // ⚠️ ORDERING RULE: land the FILE first, set the RIS flag SECOND. The flag is the
        // RIS's only "report exists" signal — flagging first would advertise a report that
        // hasn't arrived. The reverse order is safe: a file not yet flagged self-heals.
        if (dest.TYPE === 'RIS_SFTP') {
            const sftpDest = dest as RadioSftpDestination;
            loggerService.info(`RIS-FILE: uploading ${fileName} via SFTP to ${sftpDest.HOST}:${sftpDest.PORT ?? 22} ${sftpDest.REMOTE_DIR} (dest=${dest.DEST_ID})`);
            await withRetry(async () => {
                const remotePath = await sftpUpload(sftpDest, fileName, bytes); // 1. upload (tmp -> remote rename)
                loggerService.info(`RIS-FILE: uploaded OK -> ${remotePath}; now flagging RIS (Report_Status=1)`);
                await markReportGenerated(ptRegNo, typeOfInvest); // 2. then flag RIS
            }, 'ris-sftp-report');
            loggerService.info(`RIS-FILE: ✅ DELIVERED via SFTP ${fileName} (upload + RIS flag done)`);
        } else {
            const outputDir = (dest as Extract<ConfigurationDestination, { TYPE: 'RIS_FILE' }>).OUTPUT_DIR;
            const filePath = path.join(outputDir, fileName);
            loggerService.info(`RIS-FILE: writing PDF to ${filePath} (dest=${dest.DEST_ID})`);
            await withRetry(async () => {
                await atomicWrite(filePath, bytes); // 1. write file
                loggerService.info(`RIS-FILE: file written OK -> ${filePath}; now flagging RIS (Report_Status=1)`);
                await markReportGenerated(ptRegNo, typeOfInvest); // 2. then flag RIS
            }, 'ris-file-report');
            loggerService.info(`RIS-FILE: ✅ DELIVERED ${filePath} (file + RIS flag done)`);
        }
        sentTo.push(dest.DEST_ID);
    }
    return { sentTo };
}
