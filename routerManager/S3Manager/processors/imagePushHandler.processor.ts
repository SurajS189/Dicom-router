/**
 * @file  [imagePushHandler.processor.ts]
 * @description Orthanc service to upload zip to external server.
 * @author Quest-Global
 */

import path from 'path';
import fsPromises from 'fs/promises';
import { stableSeriesData } from '../../orthancManager/ImageHandler/types/stableSeries.type';
import retryS3UploadQueue from '../queue/retryS3Upload.queue';
import { CONSTANT, loggerService } from '../../utilities';
import { S3Client, WorklistClient } from '../../apiManager';
import { UploadSeriesInfo } from '../../modelsManager';
import { inspect } from 'util';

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

/**
 * Handles pushing the ZIP file in a DICOM series folder to S3 Handler.
 *
 * @param {stableSeriesData} data - Object containing series information (`seriesId`, `exportFolder`, `seriesFolder`).
 * @param {number} retries - Number of retries remaining in case of upload failure.
 * @returns {Promise<void>} A Promise that resolves once the upload (or retry) is handled.
 *
 */
export async function imagePushHandler(data: stableSeriesData, retries: number): Promise<void> {
    const { seriesId, studyId, exportFolder, seriesFolder, accessionNo } = data;

    if (!seriesId || !studyId || !exportFolder || !accessionNo) {
        throw new Error('Missing seriesId or studyId or exportFolder or accessionNo.');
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

        const marker = CONSTANT.ORTHANC.EXPORT_FOLDER + path.sep;
        const index = seriesFolderPath.indexOf(marker);

        if (index === -1) {
            throw new Error(`Path marker "${marker}" not found in: ${seriesFolderPath}`);
        }

        const fileBuffer = await fsPromises.readFile(latestZipPath);

        const uploadInfo = await S3Client.getUploadUrls(accessionNo, [seriesId]);

        const seriesEntry = uploadInfo.series.find((s: UploadSeriesInfo) => s.seriesId === seriesId);
        if (!seriesEntry || !seriesEntry.uploadUrl) {
            throw new Error(`Upload URL not found for seriesId: ${seriesId}`);
        }

        const success = await S3Client.uploadToSignedUrl(seriesEntry.uploadUrl, fileBuffer);

        if (!success) {
            throw new Error(`Upload failed for seriesId: ${seriesId}`);
        }
        await WorklistClient.updateStatusById(accessionNo, CONSTANT.PACS_SYNC_STATUS.COMPLETED);

        // Delete entire folder including all ZIPs
        try {
            await fsPromises.rm(seriesFolderPath, { recursive: true, force: true });
            loggerService.info(`Deleted folder: ${seriesFolderPath}`);
        } catch (rmErr) {
            loggerService.warn(`Failed to delete folder: ${seriesFolderPath}: ${inspect((rmErr as Error))}`);
        }

    } catch (error) {
        const remainingRetries = retries ?? 0;
        loggerService.warn(`remaining retry upload: ${inspect(remainingRetries)}`);
        if (remainingRetries > 0) {
            retryS3UploadQueue.enqueue({ ...data, retries: remainingRetries });
        }
        loggerService.error(`Error uploading ZIP file for seriesId ${data?.seriesId}: ${inspect((error as Error))}`);
        throw error;
    }
}
