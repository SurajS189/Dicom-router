/**
 * @file  [stableSeries.controller.ts]
 * @description The controller file for receiving series id and adding to message queue
 * @author Quest-Global  
 */

import stableSeriesQueue from "../../../S3Manager/queue/stableSeries.queue";
import { stableSeriesData } from "../types/stableSeries.type";

export async function stableSeriesReceiveData(data: stableSeriesData): Promise<void> {
  if (!data?.seriesId) throw new Error('seriesId is required');
  stableSeriesQueue.enqueue(data);
}