/**
 * @file  [worklist-data.queue.ts]
 * @description Worklist message queue for queuing.
 * @author Quest-Global
 */

import { WorklistQueueItem } from '../../../models-manager/worklist.model';
import { PersistentQueue } from '../../../db-manager/utilities';
import { loggerService } from '../../../utilities';
import { inspect } from 'util';
import { getAllowedSources, isSourceAllowed } from '../utils/mwl-source-filter.util';
import { convertJsonToDicomJson } from '../controllers/mwl.controller';
import { scrubWorklistItemName } from '../../../db-manager/utilities/payload-scrub';

export class WorklistDataQueueClass extends PersistentQueue<WorklistQueueItem> {
    constructor() {
        super('Worklist-DataQueue');
    }

    /** Drops the patient name from the stored payload once the item has succeeded. */
    protected async scrubAfterDone(item: WorklistQueueItem): Promise<WorklistQueueItem> {
        return scrubWorklistItemName(item);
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

            if (isSourceAllowed(payload?.source)) {
                await convertJsonToDicomJson(payload, payload?.id);
                loggerService.info(`Processed worklist data with id: ${payload.id} successfully.`);
            } else {
                loggerService.info(`Skipping worklist item with id: ${payload.id} for source: ${payload?.source} as it is not in the allowed sources: ${getAllowedSources().join(', ')}`);
            }
        } catch (error) {
            loggerService.error(`Failed processing worklist data: ${inspect(error)}`);
            throw error; // VERY IMPORTANT — lets parent increment retry
        }
    }
}

// Export the instance
export const WorklistDataQueue = new WorklistDataQueueClass();
