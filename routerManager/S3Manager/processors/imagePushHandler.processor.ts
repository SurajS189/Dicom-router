/**
 * @file  [imagePushHandler.processor.ts]
 * @description Orthanc service to upload zip to external server.
 * @author Quest-Global  
 */

import path from "path";
import fsPromises from "fs/promises";
import { stableSeriesData } from "../../orthancManager/ImageHandler/types/stableSeries.type";
import retryS3UploadQueue from "../queue/retryS3Upload.queue";

function extractTimestampFromFilename(filename: string, seriesId: string): number {
    const regex = new RegExp(`^${seriesId}_(\\d{8}_\\d{6})\\.zip$`);
    const match = filename.match(regex);
    if (!match) return 0;

    const timestampStr = match[1];
    const datetimeStr = `${timestampStr.slice(0, 4)}-${timestampStr.slice(4, 6)}-${timestampStr.slice(6, 8)}T${timestampStr.slice(9, 11)}:${timestampStr.slice(11, 13)}:${timestampStr.slice(13, 15)}`;

    const parsed = new Date(datetimeStr);
    return parsed.getTime();
}


export async function imagePushHandler(data: stableSeriesData, retries: number): Promise<void> {
    const { seriesId, exportFolder, seriesFolder } = data;

    if (!seriesId || !exportFolder) {
        throw new Error("Missing seriesId or exportFolder.");
    }

    const seriesFolderPath = path.join(exportFolder, seriesId);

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
            console.warn(`No ZIPs found in folder for seriesId: ${seriesId}`);
            return;
        }

        const latestZip = matchingZips[0];
        const latestZipPath = path.join(seriesFolderPath, latestZip.name);

        // Needs to handle for s3 handle.
        console.log("Needs to handle s3",latestZipPath);

        // Delete entire folder including all ZIPs
        await fsPromises.rm(seriesFolderPath, { recursive: true, force: true })
            .then(() => console.log(`Deleted folder: ${seriesFolderPath}`))
            .catch(err => console.warn(`Failed to delete folder: ${seriesFolderPath}`, err));


    } catch (error) {
        const remainingRetries = retries ?? 0;
        console.log(`remaining retry upload: `, remainingRetries)
        if (remainingRetries > 0) {
            retryS3UploadQueue.enqueue({ ...data, retries: remainingRetries });
        }
        console.error(`Error uploading ZIP file for seriesId ${data?.seriesId}:`);
        throw error;
    }
}