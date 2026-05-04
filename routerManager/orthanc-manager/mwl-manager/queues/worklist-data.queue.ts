/**
 * @file  [worklist-data.queue.ts]
 * @description Worklist message queue for queuing.
 * @author Quest-Global
 */

import { WorklistQueueItem } from '../../../models-manager/worklist.model';
import { PersistentQueue } from '../../../db-manager/utilities';
import { loggerService } from '../../../utilities';
import { inspect } from 'util';
import { convertJsonToDicomJson } from '../controllers/mwl.controller';
import { ENVIRONMENT } from '../../../configuration-manager';

export class WorklistDataQueueClass extends PersistentQueue<WorklistQueueItem> {
    constructor() {
        super('Worklist-DataQueue');
    }

    /**
     * Handles the processing of worklist data messages.
     * @param payload - The worklist data payload to process.
     */
    async handle(payload: WorklistQueueItem) {
        try {
            if (!payload?.id) {
                loggerService.warn(`Skipping worklist item because id is missing.`);
                return;
            }

            if(payload?.source === ENVIRONMENT.REPORT_DEFAULT_SOURCE) {
                await convertJsonToDicomJson(payload, payload?.id);
                loggerService.info(`Processed worklist data with id: ${payload.id} ~ ${payload?.patient_name} successfully.`);
            } else {
                loggerService.info(`Skipping worklist item with id: ${payload.id} ~ ${payload?.patient_name} for source: ${payload?.source} as it does not match the expected source: ${ENVIRONMENT.REPORT_DEFAULT_SOURCE}`);
            }
        } catch (error) {
            loggerService.error(`Failed processing worklist data: ${inspect(error)}`);
            throw error; // VERY IMPORTANT — lets parent increment retry
        }
    }
}

// Export the instance
export const WorklistDataQueue = new WorklistDataQueueClass();
