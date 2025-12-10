/**
 * @file  [stableSeries.controller.ts]
 * @description The controller file for receiving series id and adding to message queue
 * @author Quest-Global
 */

import { OrthancPayload } from '../../../modelsManager';
import stableSeriesQueue from '../../../S3Manager/queue/stableSeries.queue';

/**
 * Receives data containing a series ID and enqueues it into the stableSeriesQueue.
 *
 * @param {StableSeriesData} data - The data object containing the seriesId to enqueue.
 * @returns {Promise<void>} A promise that resolves when the data is successfully enqueued.
 */
export async function stableSeriesReceiveData(data: OrthancPayload): Promise<void> {
    stableSeriesQueue.enqueue(data);
}
