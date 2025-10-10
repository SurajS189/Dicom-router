/**
 * @file  [retryS3Upload.queue.ts]
 * @description Orthanc message queue for queuing failed S3 Uploads.
 * @author Quest-Global
 */

import { stableSeriesData } from '../../orthancManager/ImageHandler/types/stableSeries.type';
import { GenericQueue } from '../../utilities';

const RetryS3UploadQueue = new GenericQueue<stableSeriesData>('Orthanc-RetryS3UploadQueue');

export default RetryS3UploadQueue;
