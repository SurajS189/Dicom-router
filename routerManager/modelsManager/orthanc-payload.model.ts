/**
 * @file  [orthanc-payload.model.ts]
 * @description The type for stableSeries data that will be used in the queue.
 * @author Quest-Global
 */

import { StableSeriesData } from './stable-series.model';
import { WorklistModel } from './worklist.model';

export type OrthancPayload = {
    stableSeries: StableSeriesData;
    worklist: WorklistModel;
};
