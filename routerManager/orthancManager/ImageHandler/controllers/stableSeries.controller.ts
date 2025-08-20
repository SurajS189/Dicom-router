/**
 * @file  [stableSeries.controller.ts]
 * @description The controller file for receiving series id and adding to message queue
 * @author Quest-Global  
 */

import stableSeriesQueue from "../../../S3Manager/queue/stableSeries.queue";
import { stableSeriesData } from "../types/stableSeries.type";

/**
 * Receives data containing a series ID and enqueues it into the stableSeriesQueue.
 *
 * @param {stableSeriesData} data - The data object containing the seriesId to enqueue.
 * @throws {Error} Throws an error if the seriesId is missing from the data object.
 * @returns {Promise<void>} A promise that resolves when the data is successfully enqueued.
 */
export async function stableSeriesReceiveData(data: stableSeriesData): Promise<void> {
  if (!data?.seriesId) throw new Error('seriesId is required');
  stableSeriesQueue.enqueue(data);
}