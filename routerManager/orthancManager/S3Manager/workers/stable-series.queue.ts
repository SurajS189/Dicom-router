/**
 * @file  [stable-series.queue.ts]
 * @description Orthanc message queue for queuing.
 * @author Quest-Global
 */

import { OrthancPayload, ServiceRequestModel } from '../../../modelsManager';
import { PersistentQueue } from '../../../dbManager/utilities';
import { CONSTANT, loggerService, parseDate } from '../../../utilities';
import { imagePushHandler } from '../processors/imagePushHandler.processor';
import { inspect } from 'util';
import { WorklistService } from '../../../dbManager/services';
import { normalizePatientAge } from '../../../utilities/normalize-age';

/**
 * Maps incoming order/worklist data into a ServiceRequestModel
 */
export function mapToServiceRequestModel(worklist: any): ServiceRequestModel {
    const patient = {
        id: worklist?.patientID ? String(worklist?.patientID) : undefined,
        name: worklist?.patientName ? String(worklist?.patientName) : CONSTANT.DEFAULT_PATIENT_NAME,
        gender: worklist?.patientSex ? String(worklist?.patientSex) : undefined,
        age: normalizePatientAge(worklist?.patientAge),
    };
    const visit = {
        id: worklist?.patientID ? String(worklist?.patientID) : undefined,
        visitStatus: CONSTANT.DEFAULT_VISIT_STATUS,
    };

    worklist.patientID = worklist?.patientID ? String(worklist?.patientID) : undefined;
    worklist.studyDateVal = worklist?.studyDate ? String(worklist?.studyDate) : null;
    worklist.studyDate = worklist?.studyDate ? parseDate(String(worklist?.studyDate)) : null;
    worklist.ascensionNumber = worklist?.ascensionNumber ? String(worklist?.ascensionNumber) : undefined;
    worklist.numberOfImages = worklist?.numberOfImages ? String(worklist?.numberOfImages) : undefined;
    worklist.numberOfSeries = worklist?.numberOfSeries ? String(worklist?.numberOfSeries) : undefined;
    worklist.studyNumber = worklist?.studyNumber ? String(worklist?.studyNumber) : undefined;
    worklist.pacsSyncStatus = CONSTANT.PACS_SYNC_STATUS.STARTED;

    const fullPayload: ServiceRequestModel = {
        patient,
        visit,
        worklist,
    };

    return fullPayload;
}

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
            const worklistData = mapToServiceRequestModel(worklist);
            const accession = String(worklist?.ascensionNumber || '');

            // Create Worklist entry if needed
            let innovxcareId: string | undefined;

            if (accession.startsWith('SparkID_')) {
                const data = accession.split('_');
                if (data.length >= 2) {
                    innovxcareId = data[1];
                }
                if (innovxcareId && stableSeries) {
                    stableSeries.studyId = innovxcareId;
                }
                loggerService.info(`Accession '${accession}' recognized as Spark-origin. Skipping worklist creation.`);
                loggerService.info(`Already existing worklist, innovxcareId=${innovxcareId} assigned to stableSeries.studyId`);
            } else {
                loggerService.info('Creating worklist entry via WorklistClient.create()');
                const response = await WorklistService.createAndStoreServiceRequest(worklistData);
                const { study } = response?.data || {};
                innovxcareId = study?.id;

                if (innovxcareId && stableSeries) {
                    stableSeries.studyId = innovxcareId;
                    loggerService.info(`Worklist created, innovxcareId=${innovxcareId} assigned to stableSeries.studyId`);
                } else {
                    loggerService.warn('WorklistClient.create() returned no id. stableSeries.studyId not set.');
                }
            }

            // Push images
            await imagePushHandler(stableSeries, worklist);

            loggerService.info(`Processed seriesId ${stableSeries?.seriesId} successfully.`);
        } catch (error) {
            loggerService.error(`Failed processing seriesId ${payload?.stableSeries?.seriesId}: ${inspect(error)}`);
            throw error; // VERY IMPORTANT — lets parent increment retry
        }
    }
}

// Export the instance
export const OrthancStableSeriesQueue = new OrthancStableSeriesQueueClass();
