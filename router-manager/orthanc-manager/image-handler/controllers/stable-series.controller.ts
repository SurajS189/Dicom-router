/**
 * @file  [stable-series.controller.ts]
 * @description The controller file for receiving series id and adding to message queue
 * @author Quest-Global
 */

import { OrthancPayload } from '../../../models-manager';
import { OrthancStableSeriesQueue } from '../../s3-manager/workers/stable-series.queue';
import { loggerService } from '../../../utilities';

/**
 * Receives data containing a series ID and enqueues it into the OrthancStableSeriesQueue.
 *
 * @param {StableSeriesData} data - The data object containing the seriesId to enqueue.
 * @returns {Promise<void>} A promise that resolves when the data is successfully enqueued.
 */
export async function stableSeriesReceiveData(data: OrthancPayload): Promise<void> {
    // Orthanc sends the payload with every value as a string, so that queue
    // ordering is never left comparing strings.
    const priority = Number(data?.stableSeries?.priority ?? 0) || 0;

    loggerService.info(`Priority: ${priority}`);
    await OrthancStableSeriesQueue.enqueue(data, priority);
}
