/**
 * @file  [stableSeries.type.ts]
 * @description The type for stableSeries data that will be used in the queue.
 * @author Quest-Global
 */

export interface stableSeriesData {
  event?: string;
  seriesId: string;
  studyId: string;
  timestamp: string;
  filePath: string;
  seriesFolder: string,
  exportFolder: string;
  accessionNo: string;
  retries?: number; // for queues to retry upload
}
