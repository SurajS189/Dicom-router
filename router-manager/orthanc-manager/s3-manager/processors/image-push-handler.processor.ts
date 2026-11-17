/**
 * @file  [image-push-handler.processor.ts]
 * @description Orthanc service to upload zip to external server.
 * @author Quest-Global
 */

import path from 'path';
import fsPromises from 'fs/promises';
import { CONSTANT, loggerService } from '../../../utilities';
import { S3Client, WorklistClient } from '../../../api-manager';
import { StableSeriesData, UploadSeriesInfo } from '../../../models-manager';
import { inspect } from 'util';
import { deleteCompletedWorklists } from '../../mwl-manager/controllers/mwl.controller';
import { WorklistUpdateModel } from '../../../models-manager/worklist.model';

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
        // Empty hints are left out, so an update never blanks a value the backend already has.
        seriesDescription: data?.seriesDescription ? String(data.seriesDescription) : undefined,
        sopClassUids: data?.sopClassUids ? String(data.sopClassUids) : undefined,
        srTitleCode: data?.srTitleCode ? String(data.srTitleCode) : undefined,
        srTemplateId: data?.srTemplateId ? String(data.srTemplateId) : undefined,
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

/**
 * Handles pushing the ZIP file in a DICOM series folder to S3 Handler.
 *
 * @param {StableSeriesData} data - Object containing series information (`seriesId`, `studyId`, `seriesFolder`).
 * @returns {Promise<void>} A Promise that resolves once the upload (or retry) is handled.
 *
 */
export async function imagePushHandler(data: StableSeriesData, worklist: any): Promise<void> {
    const { seriesId, studyId, seriesFolder } = data;

    if (!seriesId || !studyId || !seriesFolder) {
        throw new Error('Missing seriesId or studyId or seriesFolder.');
    }

    const seriesFolderPath = seriesFolder;

    try {
        const st = await fsPromises.stat(seriesFolderPath);
        if (!st.isDirectory()) {
            throw new Error(`seriesFolderPath is not a directory: ${seriesFolderPath}`);
        }
    } catch (error) {
        loggerService.warn(`Series folder not found for seriesId = ${seriesId}: ${seriesFolderPath}; error: ${inspect(error)}`);
        return;
    }

    try {

        const files = await fsPromises.readdir(seriesFolderPath);
        const matchingZips = files
            .filter(file => file.startsWith(`${seriesId}_`) && file.endsWith('.zip'))
            .map(file => ({
                name: file,
                timestamp: extractTimestampFromFilename(file, seriesId),
            }))
            .filter(file => file.timestamp > 0)
            .sort((a, b) => b.timestamp - a.timestamp);

        if (matchingZips.length === 0) {
            loggerService.warn(`No ZIPs found in folder for seriesId: ${seriesId}`);
            return;
        }

        const latestZip = matchingZips[0];
        const latestZipPath = path.join(seriesFolderPath, latestZip.name);

        const fileBuffer = await fsPromises.readFile(latestZipPath);

        const uploadInfo = await S3Client.getUploadUrls(studyId, [seriesId]);

        const seriesEntry = uploadInfo.series.find((s: UploadSeriesInfo) => s.seriesId === seriesId);
        if (!seriesEntry || !seriesEntry.uploadUrl) {
            throw new Error(`Upload URL not found for seriesId: ${seriesId}`);
        }

        const success = await S3Client.uploadToSignedUrl(seriesEntry.uploadUrl, fileBuffer);

        if (!success) {
            throw new Error(`Upload failed for seriesId: ${seriesId} for patient: ${worklist?.patientName}`);
        }

        const worklistUpdatePayload = mapStableSeriesDataToWorklistPayload(worklist);
        loggerService.info(`Worklist update data for ${studyId} :: ${JSON.stringify(worklistUpdatePayload)}`);
        await WorklistClient.updateWorklistById(studyId, worklistUpdatePayload);
        await deleteCompletedWorklists(studyId);

        // Delete entire folder including all ZIPs
        try {
            await fsPromises.rm(seriesFolderPath, { recursive: true, force: true });
            loggerService.info(`Deleted folder: ${seriesFolderPath}`);
        } catch (rmErr) {
            loggerService.warn(`Failed to delete folder: ${seriesFolderPath}: ${inspect((rmErr as Error))}`);
        }

    } catch (error) {
        loggerService.error(`Error uploading ZIP file for seriesId ${data?.seriesId}: ${inspect((error as Error))}`);
        throw error;
    }
}
