/**
 * @file  [stableSeries.model.ts]
 * @description The type for stableSeries data that will be used in the queue.
 * @author Quest-Global
 */

export type StableSeriesData = {
    event?: string;
    orthancInstanceId?: string;
    seriesId: string;
    studyId: string;
    timestamp: string;
    seriesFolder?: string;
    exportFolder?: string;
    retries?: number; // for queues to retry upload
    priority?: number;
    imagePush?: boolean; // to check if image push is required or not
};
