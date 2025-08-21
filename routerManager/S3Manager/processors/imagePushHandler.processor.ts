/**
 * @file  [imagePushHandler.processor.ts]
 * @description Orthanc service to upload zip to external server.
 * @author Quest-Global  
 */

import path from "path";
import fs from "fs";
import fsPromises from "fs/promises";
import { stableSeriesData } from "../../orthancManager/ImageHandler/types/stableSeries.type";
import retryS3UploadQueue from "../queue/retryS3Upload.queue";
import { CONSTANT, S3Service, loggerService } from "../../utilities";
import { ENVIRONMENT } from "../../configurationManager";
import { fileURLToPath } from "url";
const __filename = fileURLToPath(import.meta.url);
const logger = loggerService.createLogger(__filename);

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
    const { seriesId, exportFolder, seriesFolder } = data;

    if (!seriesId || !exportFolder) {
        throw new Error("Missing seriesId or exportFolder.");
    }

    const seriesFolderPath = seriesFolder;

    try {
        const st = await fsPromises.stat(seriesFolderPath);
        if (!st.isDirectory()) {
            throw new Error(`seriesFolderPath is not a directory: ${seriesFolderPath}`);
        }
    } catch (err) {
        logger.warn(`Series folder not found for seriesId = ${seriesId}: ${seriesFolderPath}; error: ${err}`);
        return;
    }

    try {

        const files = await fsPromises.readdir(seriesFolderPath);
        const matchingZips = files
            .filter(file => file.startsWith(`${seriesId}_`) && file.endsWith(".zip"))
            .map(file => ({
                name: file,
                timestamp: extractTimestampFromFilename(file, seriesId),
            }))
            .filter(file => file.timestamp > 0)
            .sort((a, b) => b.timestamp - a.timestamp);

        if (matchingZips.length === 0) {
            logger.warn(`No ZIPs found in folder for seriesId: ${seriesId}`);
            return;
        }

        const latestZip = matchingZips[0];
        const latestZipPath = path.join(seriesFolderPath, latestZip.name);

        const marker = CONSTANT.ORTHANC.EXPORT_FOLDER + path.sep;
        const index = seriesFolderPath.indexOf(marker);

        if (index === -1) {
            throw new Error(`Path marker "${marker}" not found in: ${seriesFolderPath}`);
        }

        const folderName = seriesFolderPath.slice(index + marker.length);
        const fileName = latestZip.name;
        const readStream = fs.createReadStream(latestZipPath);

        const uploadDCMFile = {
            name: fileName,
            data: readStream,
        };


        if (!ENVIRONMENT.ENVIRONMENT_NODE_ENV) {
            throw new Error("Missing ENVIRONMENT_NODE_ENV");
        }

        if (!uploadDCMFile.name || !uploadDCMFile.data) {
            throw new Error("Invalid file for upload");
        }

        const uploadKey = `${ENVIRONMENT.ENVIRONMENT_NODE_ENV}/DICOM/study/${folderName}/series`;

        await S3Service.uploadFile(uploadDCMFile, uploadKey);

        // Delete entire folder including all ZIPs
        try {
            await fsPromises.rm(seriesFolderPath, { recursive: true, force: true });
            logger.info(`Deleted folder: ${seriesFolderPath}`);
        } catch (rmErr) {
            logger.warn(`Failed to delete folder: ${seriesFolderPath}`, { err: (rmErr as Error).message });
        }

    } catch (error) {
        const remainingRetries = retries ?? 0;
        logger.info(`remaining retry upload: `, remainingRetries)
        if (remainingRetries > 0) {
            retryS3UploadQueue.enqueue({ ...data, retries: remainingRetries });
        }
        logger.error(`Error uploading ZIP file for seriesId ${data?.seriesId}`,{ err: (error as Error).message });
        throw error;
    }
}