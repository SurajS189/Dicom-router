/**
 * @file  [stableSeries.queue.ts]
 * @description Orthanc message queue for queuing.
 * @author Quest-Global
 */

import { OrthancPayload } from '../../../modelsManager';
import { PersistentQueue } from '../../../dbManager/dbInfra';
import { CONSTANT, loggerService } from '../../../utilities';
import { WorklistClient } from '../../../apiManager';
import { ENVIRONMENT } from '../../../configurationManager';
import { imagePushHandler } from '../processors/imagePushHandler.processor';
import { inspect } from 'util';

export class OrthancStableSeriesQueueClass extends PersistentQueue<OrthancPayload> {
    constructor() {
        super('Orthanc-StableSeriesQueue');
    }

    /**
     * This method is executed automatically by the queue’s asynchronous worker system.
     *
     * @param payload - The combined payload containing: `stableSeries`,`worklist`
     *
     * @returns A promise that resolves once the stable series and worklist operations are completed.
     */
    async handle(payload: OrthancPayload) {
        const { stableSeries, worklist } = payload;

        loggerService.info(`Processing seriesId: ${stableSeries?.seriesId}`);

        try {
            // Normalize worklist
            worklist.studyDate = worklist?.studyDate != null ? new Date(worklist?.studyDate) : null;

            worklist.ascensionNumber = worklist?.ascensionNumber != null ? String(worklist?.ascensionNumber) : undefined;

            worklist.numberOfImages = worklist?.numberOfImages !== '' ? String(worklist?.numberOfImages) : undefined;

            worklist.numberOfSeries = worklist?.numberOfSeries !== '' ? String(worklist?.numberOfSeries) : undefined;

            worklist.studyNumber = worklist?.studyNumber ? String(worklist?.studyNumber) : undefined;

            worklist.pacsSyncStatus = CONSTANT.PACS_SYNC_STATUS.STARTED;

            const accession = String(worklist?.ascensionNumber || '');

            // Create Worklist entry if needed
            let innovxcareId: string | undefined;

            if (accession.startsWith('SparkID_')) {
                loggerService.info(`Accession '${accession}' is Spark-origin. Skipping worklist creation.`);
            } else {
                loggerService.info('Creating worklist entry via WorklistClient.create()');
                const response = await WorklistClient.create(worklist);
                innovxcareId = response?.id;

                if (innovxcareId && stableSeries) {
                    stableSeries.studyId = innovxcareId;
                    loggerService.info(`Worklist created, innovxcareId=${innovxcareId} assigned to stableSeries.studyId`);
                } else {
                    loggerService.warn('WorklistClient.create() returned no id. stableSeries.studyId not set.');
                }
            }

            // Push images
            const retryCount = Number(ENVIRONMENT.S3_UPLOAD_RETRY_COUNT ?? 2);
            await imagePushHandler(stableSeries, retryCount);

            loggerService.info(`Processed seriesId ${stableSeries?.seriesId} successfully.`);
        } catch (error) {
            loggerService.error(`Failed processing seriesId ${payload?.stableSeries?.seriesId}: ${inspect(error)}`);
            throw error; // VERY IMPORTANT — lets parent increment retry
        }
    }
}

// Export the instance
export const OrthancStableSeriesQueue = new OrthancStableSeriesQueueClass();
