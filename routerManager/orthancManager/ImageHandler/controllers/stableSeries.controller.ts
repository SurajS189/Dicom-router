/**
 * @file  [stableSeries.controller.ts]
 * @description The controller file for receiving series id and adding to message queue
 * @author Quest-Global
 */

import { OrthancPayload } from '../../../modelsManager';
import { OrthancStableSeriesQueue } from '../../../S3Manager/workers/stable-series.queue';

/**
 * Receives data containing a series ID and enqueues it into the OrthancStableSeriesQueue.
 *
 * @param {StableSeriesData} data - The data object containing the seriesId to enqueue.
 * @returns {Promise<void>} A promise that resolves when the data is successfully enqueued.
 */
export async function stableSeriesReceiveData(data: OrthancPayload): Promise<void> {
    await OrthancStableSeriesQueue.enqueue(data);
}
