/**
 * @file  [image-push-handler.processor.ts]
 * @description Orthanc service to upload zip to external server.
 * @author Quest-Global
 */

import path from 'path';
import fsPromises from 'fs/promises';
import { CONSTANT, loggerService } from '../../../utilities';
import { maskPhi } from '../../../utilities/phi-mask';
import { S3Client, WorklistClient } from '../../../api-manager';
import { StableSeriesData, UploadSeriesInfo } from '../../../models-manager';
import { inspect } from 'util';
import { deleteCompletedWorklists } from '../../mwl-manager/controllers/mwl.controller';
import { WorklistUpdateModel } from '../../../models-manager/worklist.model';
import { ENVIRONMENT } from '../../../configuration-manager';
import { readStructuredReportArchive } from './structured-report-archive';

/**
 * Extracts a timestamp from a filename based on the given seriesId.
 *
 * @param {string} filename - The name of the file with seriedID & timestamp.
 * @param {string} seriesId - The ID of the series (used to match filename prefix).
 * @returns {number} The extracted timestamp in milliseconds, or 0 if invalid.
 */
function extractTimestampFromFilename(filename: string, seriesId: string): number {
    const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const safeSeries = escapeRegExp(seriesId);
    const regex = new RegExp(`^${safeSeries}_(\\d{8}_\\d{6})\\.zip$`);
    const match = filename.match(regex);
    if (!match) return 0;

    const timestampStr = match[1];
    const datetimeStr = `${timestampStr.slice(0, 4)}-${timestampStr.slice(4, 6)}-${timestampStr.slice(6, 8)}T${timestampStr.slice(9, 11)}:${timestampStr.slice(11, 13)}:${timestampStr.slice(13, 15)}`;

    const parsed = new Date(datetimeStr);
    return isNaN(parsed.getTime()) ? 0 : parsed.getTime();
}

function mapStableSeriesDataToWorklistPayload(data: any): WorklistUpdateModel {
    return {
        pacsSyncStatus: CONSTANT.PACS_SYNC_STATUS.SCANNED,
        studyDateVal: data?.studyDateVal ? data?.studyDateVal : undefined,
        studyDate: data?.studyDate ? data?.studyDate : undefined,
        studyNumber: data?.studyNumber ? String(data?.studyNumber) : undefined,
        studyDescription: data?.studyDescription ? String(data?.studyDescription) : undefined,
        numberOfSeries: toNumberOrUndefined(data?.numberOfSeries),
        numberOfImages: toNumberOrUndefined(data?.numberOfImages),
        studyUuid: data?.studyUUID ? String(data?.studyUUID) : undefined,
    };
}

const toNumberOrUndefined = (val: string): number | undefined => {
    if (val === null || val === undefined) return undefined;

    if (typeof val === 'string' && val.trim() === '') {
        return undefined;
    }

    const num = Number(val);
    return Number.isFinite(num) ? num : undefined;
};

async function readLatestSeriesArchive(seriesFolder: string, seriesId: string): Promise<Buffer | undefined> {
    try {
        const st = await fsPromises.stat(seriesFolder);
        if (!st.isDirectory()) throw new Error('Series export path is not a directory.');
    } catch (error) {
        loggerService.warn(`Series folder not found for seriesId = ${seriesId}: ${seriesFolder}; error: ${inspect(error)}`);
        return undefined;
    }

    const files = await fsPromises.readdir(seriesFolder);
    const [latestZip] = files
        .filter(file => file.startsWith(`${seriesId}_`) && file.endsWith('.zip'))
        .map(file => ({ name: file, timestamp: extractTimestampFromFilename(file, seriesId) }))
        .filter(file => file.timestamp > 0)
        .sort((a, b) => b.timestamp - a.timestamp);
    if (!latestZip) {
        loggerService.warn(`No ZIPs found in folder for seriesId: ${seriesId}`);
        return undefined;
    }
    return fsPromises.readFile(path.join(seriesFolder, latestZip.name));
}

export async function imagePushHandler(data: StableSeriesData, worklist: any): Promise<void> {
    const { seriesId, studyId, seriesFolder } = data;
    const srOnly = ENVIRONMENT.DICOM_CLOUD_UPLOAD_MODE === 'sr-only';
    // An SR queued while the mode was on has no local archive, even after switching back to all.
    const verifySR = srOnly || (!seriesFolder && Boolean(data.orthancInstanceId));
    if (!seriesId || !studyId || (!verifySR && !seriesFolder)) {
        throw new Error('Missing seriesId, studyId, or seriesFolder.');
    }

    try {
        const srArchive = verifySR
            ? await readStructuredReportArchive(ENVIRONMENT.ORTHANC_STATUS_URL ?? CONSTANT.ORTHANC.STATUS_URL, data)
            : undefined;
        const fileBuffer = verifySR ? srArchive?.bytes : await readLatestSeriesArchive(seriesFolder!, seriesId);

        if (!fileBuffer) {
            if (verifySR) loggerService.info(`Cloud upload skipped for series ${seriesId}. No verified SR instance.`);
            return;
        }

        const objectId = srArchive?.objectId ?? seriesId;
        const uploadInfo = await S3Client.getUploadUrls(studyId, [objectId]);

        const seriesEntry = uploadInfo.series.find((s: UploadSeriesInfo) => s.seriesId === objectId);
        if (!seriesEntry || !seriesEntry.uploadUrl) {
            throw new Error(`Upload URL not found for seriesId: ${seriesId}`);
        }

        const success = await S3Client.uploadToSignedUrl(seriesEntry.uploadUrl, fileBuffer);

        if (!success) {
            throw new Error(`Upload failed for seriesId: ${seriesId} for patient: ${maskPhi(worklist?.patientID)}`);
        }

        const worklistUpdatePayload = mapStableSeriesDataToWorklistPayload(worklist);
        loggerService.info(`Worklist update data for ${studyId} :: ${JSON.stringify(worklistUpdatePayload)}`);
        await WorklistClient.updateWorklistById(studyId, worklistUpdatePayload);
        await deleteCompletedWorklists(studyId);

        if (verifySR || !seriesFolder) return;
        // seriesFolder is the shared export folder, so delete only this series' ZIPs
        const zips = (await fsPromises.readdir(seriesFolder))
            .filter(file => file.startsWith(`${seriesId}_`) && file.endsWith('.zip'));
        for (const zip of zips) {
            try {
                await fsPromises.rm(path.join(seriesFolder, zip), { force: true });
                loggerService.info(`Deleted uploaded ZIP: ${zip}`);
            } catch (rmErr) {
                loggerService.warn(`Failed to delete ZIP ${zip}: ${inspect((rmErr as Error))}`);
            }
        }

    } catch (error) {
        loggerService.error(`Error uploading ZIP file for seriesId ${data?.seriesId}: ${inspect((error as Error))}`);
        throw error;
    }
}
