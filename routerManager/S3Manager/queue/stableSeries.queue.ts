/**
 * @file  [stableSeries.queue.ts]
 * @description Orthanc message queue for queuing.
 * @author Quest-Global
 */

import { stableSeriesData } from '../../orthancManager/ImageHandler/types/stableSeries.type';
import { GenericQueue } from '../../utilities';

const OrthancStableSeriesQueue = new GenericQueue<stableSeriesData>('Orthanc-StableSeriesQueue');

export default OrthancStableSeriesQueue;
