/**
 * @file  [stableSeries.queue.ts]
 * @description Orthanc message queue for queuing.
 * @author Quest-Global
 */

import { OrthancPayload } from '../../modelsManager';
import { GenericQueue } from '../../utilities';

const OrthancStableSeriesQueue = new GenericQueue<OrthancPayload>('Orthanc-StableSeriesQueue');

export default OrthancStableSeriesQueue;
