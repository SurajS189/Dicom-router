/**
 * @file  [retryS3Upload.queue.ts]
 * @description Orthanc message queue for queuing failed S3 Uploads.
 * @author Quest-Global
 */

import { StableSeriesData } from '../../modelsManager';
import { GenericQueue } from '../../utilities';

const RetryS3UploadQueue = new GenericQueue<StableSeriesData>('Orthanc-RetryS3UploadQueue');

export default RetryS3UploadQueue;
