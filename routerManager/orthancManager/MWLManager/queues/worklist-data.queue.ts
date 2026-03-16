/**
 * @file  [worklist-data.queue.ts]
 * @description Worklist message queue for queuing.
 * @author Quest-Global
 */

import { WorklistQueueItem } from '../../../modelsManager/worklist.model';
import { PersistentQueue } from '../../../dbManager/utilities';
import { loggerService } from '../../../utilities';
import { inspect } from 'util';
import { convertJsonToDicomJson } from '../controllers/mwl.controller';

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

            await convertJsonToDicomJson(payload, payload?.id);
            loggerService.info(`Processed worklist data successfully.`);
        } catch (error) {
            loggerService.error(`Failed processing worklist data: ${inspect(error)}`);
            throw error; // VERY IMPORTANT — lets parent increment retry
        }
    }
}

// Export the instance
export const WorklistDataQueue = new WorklistDataQueueClass();
