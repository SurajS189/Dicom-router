import { ReportResponseItem } from '../../../models-manager/report-payload.modal';
import { ConfigurationDestination, ConfigurationSource, RadioFileDestination, RadioSftpDestination } from '../../../models-manager/configuration-service.model';
import { ReportClient } from '../../../api-manager';
import { attachmentsAsBinary } from '../../../utilities/report-util';
import { sftpReplace, sftpUpload } from '../../../utilities/sftp-util';
import { atomicWrite, atomicWriteIfAbsent } from '../../../utilities/file-util';
import { writtenFiles } from '../../../radio/radio-written-files';
import path from 'path';
import { WorklistRepository } from '../../../db-manager/repository';
import { getRisReportDate } from '../../../radio/radio-client';
import { monthDirFor, reportsFolderName, uploadExternalPdf, writeExternalPdfLocal } from './radio-ext-report';
import { getInView, markReportGenerated } from '../../../radio/radio-report-writer';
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
/**
 * Writes a Word or PDF to a Radio SFTP folder. A file the router wrote before is replaced by a
 * newer version; any other file already there was not written by the router and is kept.
 */
async function putSftp(dest: RadioSftpDestination, dir: string, name: string, bytes: Buffer): Promise<string | null> {
    const key = `sftp://${dest.HOST}/${dir.replace(/\\/g, '/')}/${name}`;
    const owned = await writtenFiles.wasWrittenByRouter(key);
    const remote = owned ? await sftpReplace(dest, dir, name, bytes) : await sftpUpload({ ...dest, REMOTE_DIR: dir }, name, bytes);
    if (remote) await writtenFiles.recordWrittenFile(key);
    return remote;
}

/** Same rule for a Radio folder on this PC. */
async function putLocal(target: string, bytes: Buffer): Promise<boolean> {
    if (await writtenFiles.wasWrittenByRouter(target)) {
        await atomicWrite(target, bytes);
        await writtenFiles.recordWrittenFile(target);
        return true;
    }
    const wrote = await atomicWriteIfAbsent(target, bytes);
    if (wrote) await writtenFiles.recordWrittenFile(target);
    return wrote;
}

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

    // Radio's own report date picks every month folder. Without it no folder can be chosen, so the
    // delivery fails here and is retried on a later poll, instead of guessing from today's date.
    const radioDate = await getRisReportDate(ptRegNo).catch(() => null);
    if (!radioDate) throw new Error(`no Radio report date for ${ptRegNo}; delivery retries on a later poll`);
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

    // Radio's own naming, verified on its reports at a live site: `<Pt_RegNo>i<In_View>.pdf`
    // (e.g. `20261023105231i1919.pdf`) — no dashes, and In_View (the test), not
    // Type_of_Invest (the department). Any other name sits in the folder unseen by Radio.
    const inView = await getInView(ptRegNo, typeOfInvest);
    const fileName = `${ptRegNo}i${inView}.pdf`;

    // Radio's "View Report" opens `Reports_<Mon><YYYY>\<RegNo>i<InView>.doc` in WORD (verified
    // in Radiology.exe + error 5174 when it is missing) and never reads the PDF. When a
    // destination sets WORD_DIR, the version's Word file (generated by Spark alongside the PDF)
    // is delivered there too, under Radio's .doc name — Word reads docx content by its bytes.
    const docName = fileName.replace(/\.pdf$/, '.doc');
    let docBytes: Buffer | undefined;
    if (risDests.some((d) => d.WORD_DIR) || fileDests.length) {
        if (!urls.docxDownloadUrl) {
            loggerService.warn(`RIS: WORD_DIR is set but report ${payload.id} version ${chosen?.versionNumber ?? '?'} has no Word file — sending the PDF only`);
        } else {
            // a failed Word download must never block the PDF
            const docx = await attachmentsAsBinary(urls.docxLocation ?? 'report.docx', urls.docxDownloadUrl).catch((e) => {
                loggerService.warn(`RIS: Word file download failed for ${payload.id} (docxLocation=${urls?.docxLocation}): ${(e as Error).message} — sending the PDF only`);
                return undefined;
            });
            if (docx?.binary?.length) docBytes = Buffer.from(docx.binary);
        }
    }

    // An existing file is never replaced: it can be a report the doctor made in Radio itself.
    // ponytail: this also skips a Spark amendment of a report we already delivered — track
    // which files the router wrote if amendments must reach Radio.
    const sentTo: string[] = [];
    for (const configured of risDests) {
        const dest = { ...configured, REMOTE_DIR: monthDirFor(configured.REMOTE_DIR, radioDate) };
        loggerService.info(`RIS-SFTP: uploading ${fileName} to ${dest.HOST}:${dest.PORT ?? 22} ${dest.REMOTE_DIR} (dest=${dest.DEST_ID})`);
        // ⚠️ ORDERING RULE: land the FILE first, set the RIS flag SECOND. The flag is the
        // RIS's only "report exists" signal — flagging first would advertise a report that
        // hasn't arrived. The reverse order is safe: a file not yet flagged self-heals.
        await withRetry(async() => {
            const remotePath = await putSftp(dest, dest.REMOTE_DIR, fileName, bytes); // 1. upload (tmp -> remote rename)
            const docPath = configured.WORD_DIR && docBytes ? await putSftp(dest, monthDirFor(configured.WORD_DIR, radioDate), docName, docBytes) : null;
            if (docPath) loggerService.info(`RIS-SFTP: uploaded Word copy -> ${docPath}`);
            // Still flag when both already exist: a retry after a failed flag lands here, and
            // the flag is idempotent (a report the doctor made in Radio is already flagged).
            if (!remotePath && !docPath) loggerService.warn(`RIS-SFTP: ⏭ ${fileName} already in ${dest.REMOTE_DIR} — not overwritten; flagging RIS only`);
            else loggerService.info(`RIS-SFTP: uploaded OK -> ${remotePath ?? docPath}; now flagging RIS (Report_Status=1)`);
            await markReportGenerated(ptRegNo, typeOfInvest); // 2. then flag RIS
            loggerService.info(`RIS-SFTP: ✅ DELIVERED ${fileName} (upload + RIS flag done)`);
        }, 'ris-sftp-report');

        // Same PDF bytes for Radio's "Attach External Report" viewer. A failure here is logged
        // and never undoes the .doc/.pdf delivery above.
        const reportDate = radioDate;
        if (!reportDate) {
            loggerService.warn(`RIS-SFTP: no Radio report date for ${ptRegNo} — External Report copy skipped`);
        } else {
            await withRetry(() => uploadExternalPdf(dest, ptRegNo, inView, reportDate, bytes), 'ris-ext-report').then(
                (remote) => loggerService.info(`RIS-SFTP: ✅ External Report copy -> ${remote}`),
                (err) => loggerService.warn(`RIS-SFTP: External Report copy failed for ${ptRegNo}: ${(err as Error).message} — .doc/.pdf already delivered`),
            );
        }
        sentTo.push(dest.DEST_ID);
    }

    // Same contract as the SFTP branch, minus the network: atomicWrite lands the PDF via
    // a temp file + rename, so the RIS can never read a half-written report, and the flag
    // is still set only once the file exists.
    for (const dest of fileDests) {
        // Only the parent folder is configured. The month folders come from Radio's report date
        // and are created when missing.
        const reportDate = radioDate;
        const pdfDir = path.join(dest.OUTPUT_DIR, reportsFolderName(reportDate, true));
        const docDir = path.join(dest.OUTPUT_DIR, reportsFolderName(reportDate, false));
        const target = path.join(pdfDir, fileName);
        loggerService.info(`RIS-FILE: writing ${fileName} to ${pdfDir} (dest=${dest.DEST_ID})`);
        await withRetry(async() => {
            const wrotePdf = await putLocal(target, bytes);
            const docTarget = docBytes ? path.join(docDir, docName) : undefined;
            const wroteDoc = docTarget && docBytes ? await putLocal(docTarget, docBytes) : false;
            if (wroteDoc) loggerService.info(`RIS-FILE: written Word copy -> ${docTarget}`);
            // Still flag when both already exist — see the SFTP branch above.
            if (!wrotePdf && !wroteDoc) loggerService.warn(`RIS-FILE: ⏭ ${target} already exists — not overwritten; flagging RIS only`);
            else loggerService.info(`RIS-FILE: written OK -> ${target}; now flagging RIS (Report_Status=1)`);
            await markReportGenerated(ptRegNo, typeOfInvest);
            loggerService.info(`RIS-FILE: ✅ DELIVERED ${fileName} (write + RIS flag done)`);
        }, 'ris-file-report');

        // External Report copy on the same PC (Radio and router together, no SFTP). Never fails the delivery above.
        if (!radioDate) {
            loggerService.warn(`RIS-FILE: no Radio report date for ${ptRegNo} — External Report copy skipped`);
        } else {
            await withRetry(() => writeExternalPdfLocal(dest.OUTPUT_DIR, ptRegNo, inView, radioDate, bytes), 'ris-ext-report-local').then(
                (target) => loggerService.info(`RIS-FILE: ✅ External Report copy -> ${target}`),
                (err) => loggerService.warn(`RIS-FILE: External Report copy failed for ${ptRegNo}: ${(err as Error).message} — .doc/.pdf already delivered`),
            );
        }
        sentTo.push(dest.DEST_ID);
    }

    return { sentTo };
}
