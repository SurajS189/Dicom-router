import { ReportResponseItem } from '../../../models-manager/report-payload.modal';
import { ConfigurationDestination, ConfigurationSource, RadioFileDestination, RadioSftpDestination } from '../../../models-manager/configuration-service.model';
import { ReportClient } from '../../../api-manager';
import { attachmentsAsBinary } from '../../../utilities/report-util';
import { sftpUpload } from '../../../utilities/sftp-util';
import { atomicWrite } from '../../../utilities/file-util';
import path from 'path';
import { WorklistRepository } from '../../../db-manager/repository';
import { markReportGenerated } from '../../../radio/radio-report-writer';
import { withRetry, loggerService } from '../../../utilities';

/**
 * Radio files reports in a month folder that rotates (`…/Radio/OCT2026`), so a fixed dir
 * goes stale on the 1st and reports land where Radio no longer looks. `{MMMYYYY}` in the
 * configured dir is replaced with the delivery month; Windows paths are case-insensitive,
 * so `OCT2026` also matches a folder Radio created as `Oct2026`. A dir without the token
 * is returned unchanged.
 * ponytail: delivery month, not study month — confirm with the vendor for cross-month reports.
 */
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];   // not toLocaleString: pkg's Node may ship without full ICU

export function resolveMonthDir(dir: string, now: Date = new Date()): string {
    return dir.replace('{MMMYYYY}', `${MONTHS[now.getMonth()]}${now.getFullYear()}`);
}

/**
 * Delivers a signed report back to the RIS device over SFTP.
 */
export async function processRISSftpReport(payload: ReportResponseItem, _source: ConfigurationSource, destination: ConfigurationDestination[]): Promise<{ sentTo: string[] } | null> {
    const risDests = destination?.filter((d): d is RadioSftpDestination => d.TYPE === 'RIS_SFTP') ?? [];
    const fileDests = destination?.filter((d): d is RadioFileDestination => d.TYPE === 'RIS_FILE') ?? [];
    if (!risDests.length && !fileDests.length) return null;

    loggerService.info(`RIS-SFTP: START report id=${payload.id} source=${payload.source} -> ${risDests.length} SFTP + ${fileDests.length} file dest(s)`);

    const local = await WorklistRepository.getByInnovxcareId(payload.id ?? '');
    const externalID: string | undefined = local?.external_id;
    if (!externalID || externalID.indexOf('-') < 0) {
        loggerService.warn(`RIS-SFTP: no local mapping/external_id for report ${payload.id}; skipping`);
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
        loggerService.warn(`RIS-SFTP: no report version for ${payload.id}`);
        return { sentTo: [] };
    }
    loggerService.info(`RIS-SFTP: keys Pt_RegNo=${ptRegNo} Type_of_Invest=${typeOfInvest}; ${versions.length} version(s) to try (newest first)`);

    let urls: Awaited<ReturnType<typeof ReportClient.getDownloadUrlsByVersion>> | undefined;
    let chosen: (typeof versions)[number] | undefined;
    for (const candidate of versions) {
        const candidateUrls = await ReportClient.getDownloadUrlsByVersion(candidate.id as string);
        if (candidateUrls?.pdfDownloadUrl) {
            urls = candidateUrls;
            chosen = candidate;
            break;
        }
        loggerService.warn(`RIS-SFTP: version ${candidate.versionNumber ?? '?'} has no PDF (pdf_location=${candidateUrls?.pdfLocation ?? 'null'}) — trying older version`);
    }
    if (!urls?.pdfDownloadUrl) {
        loggerService.warn(`RIS-SFTP: no downloadable PDF on any of ${versions.length} version(s) for ${payload.id} — nothing to fetch`);
        return { sentTo: [] };
    }
    loggerService.info(`RIS-SFTP: selected version ${chosen?.versionNumber ?? '?'}; got signed S3 URL (pdf_location=${urls.pdfLocation}); downloading PDF...`);
    const pdf = await attachmentsAsBinary(urls.pdfLocation, urls.pdfDownloadUrl);
    if (!pdf?.binary) {
        loggerService.warn(`RIS-SFTP: empty PDF for ${payload.id}`);
        return { sentTo: [] };
    }
    const bytes = Buffer.from(pdf.binary);
    loggerService.info(`RIS-SFTP: ✅ PDF FETCHED FROM S3 — ${bytes.length} bytes for Pt_RegNo=${ptRegNo} Type_of_Invest=${typeOfInvest}`);

    // Vendor-mandated filename: `<Pt_RegNo>-i-<Type_of_Invest>.pdf`, FLAT in the month
    // folder (no per-patient subfolder). The literal `-i-` separator matters: both ids
    // are numeric, so `20260722164752-16.pdf` would be ambiguous to parse back.
    const fileName = `${ptRegNo}-i-${typeOfInvest}.pdf`;

    const sentTo: string[] = [];
    for (const configured of risDests) {
        const dest = { ...configured, REMOTE_DIR: resolveMonthDir(configured.REMOTE_DIR) };
        loggerService.info(`RIS-SFTP: uploading ${fileName} to ${dest.HOST}:${dest.PORT ?? 22} ${dest.REMOTE_DIR} (dest=${dest.DEST_ID})`);
        // ⚠️ ORDERING RULE: land the FILE first, set the RIS flag SECOND. The flag is the
        // RIS's only "report exists" signal — flagging first would advertise a report that
        // hasn't arrived. The reverse order is safe: a file not yet flagged self-heals.
        await withRetry(async() => {
            const remotePath = await sftpUpload(dest, fileName, bytes); // 1. upload (tmp -> remote rename)
            loggerService.info(`RIS-SFTP: uploaded OK -> ${remotePath}; now flagging RIS (Report_Status=1)`);
            await markReportGenerated(ptRegNo, typeOfInvest); // 2. then flag RIS
        }, 'ris-sftp-report');
        loggerService.info(`RIS-SFTP: ✅ DELIVERED ${fileName} (upload + RIS flag done)`);
        sentTo.push(dest.DEST_ID);
    }

    // Same contract as the SFTP branch, minus the network: atomicWrite lands the PDF via
    // a temp file + rename, so the RIS can never read a half-written report, and the flag
    // is still set only once the file exists.
    for (const dest of fileDests) {
        const outputDir = resolveMonthDir(dest.OUTPUT_DIR);
        const target = path.join(outputDir, fileName);
        loggerService.info(`RIS-FILE: writing ${fileName} to ${outputDir} (dest=${dest.DEST_ID})`);
        await withRetry(async() => {
            await atomicWrite(target, bytes);
            loggerService.info(`RIS-FILE: written OK -> ${target}; now flagging RIS (Report_Status=1)`);
            await markReportGenerated(ptRegNo, typeOfInvest);
        }, 'ris-file-report');
        loggerService.info(`RIS-FILE: ✅ DELIVERED ${fileName} (write + RIS flag done)`);
        sentTo.push(dest.DEST_ID);
    }

    return { sentTo };
}
