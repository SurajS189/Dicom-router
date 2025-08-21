/**
 * @file  s3-service.ts
 * @description Provides utility functions for common Amazon S3 file operations.
 * @author Quest-Global
 */

import stream from 'stream';
import { promisify } from 'util';
import { S3Client, PutObjectCommand, _Object, Tag } from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { FileObject } from '../modelsManager/file-object.model';
import { ENVIRONMENT } from '../configurationManager';
import { fileURLToPath } from 'url';
import loggerService from './logger-service';

const __filename = fileURLToPath(import.meta.url);
const logger = loggerService.createLogger(__filename);
const pipeline = promisify(stream.pipeline);

// S3Service provides methods for uploading files and generating signed URLs for AWS S3.
class S3Service {
  private s3: S3Client;
  private bucketName: string;

  constructor(bucketName: string | null = null) {
    const s3Config: any = {
      region: ENVIRONMENT.AWS.ENVIRONMENT_APP_AWS_VAULT_REGION,
    };

    if (ENVIRONMENT.NODE_ENV === 'local' || ENVIRONMENT.ENVIRONMENT_NODE_ENV === 'local') {
      s3Config.credentials = {
        accessKeyId: ENVIRONMENT.S3.ENVIRONMENT_S3_BUKET_ACCESS_KEY_ID,
        secretAccessKey: ENVIRONMENT.S3.ENVIRONMENT_S3_BUKET_ACCESS_KEY,
      };
    }

    this.s3 = new S3Client(s3Config);
    this.bucketName = (bucketName || ENVIRONMENT.S3.ENVIRONMENT_S3_BUKET_NAME) ?? '';
  }

  /**
   * Generates a signed URL for uploading files (signed upload URL approach).
   * 
   * @param {string} Key - The object key (S3 path) for the file to upload.
   * @param {number} [expiresIn=3600] - Expiration time in seconds for the URL.
   * @param {Record<string, string>} [tags={}] - Optional object tags for the upload.
   * @returns {Promise<string>} The signed URL.
   */
  async getSignedUploadUrl(Key: string, expiresIn = 3600, tags: Record<string, string> = {}): Promise<string> {
    logger.info(`S3Service.getSignedUploadUrl :: ${Key}`);
    const command = new PutObjectCommand({
      Bucket: this.bucketName,
      Key,
      Tagging: new URLSearchParams(tags).toString(),
    });

    return getSignedUrl(this.s3, command, { expiresIn });
  }

  /**
   * Uploads a file stream to S3 using AWS's managed `Upload` utility.
   * 
   * @param {FileObject} file - The file object containing name and stream data.
   * @param {string} [pathPrefix='/'] - The path prefix in S3 where the file will be uploaded.
   * @param {Tag[]} [tags=[]] - Optional AWS S3 tags for the object.
   * @returns {Promise<void>} Resolves when the upload is complete.
   */
  async uploadFile(file: FileObject, pathPrefix = '/', tags: Tag[] = []): Promise<void> {
    logger.info(`S3Service.uploadFile :: ${file.name}`);
    await new Upload({
      client: this.s3,
      params: {
        Bucket: this.bucketName,
        Key: `${pathPrefix}/${file.name}`,
        Body: file.data,
        Tagging: tags.map(t => `${t.Key}=${t.Value}`).join('&'),
      },
      leavePartsOnError: false,
    }).done();
  }
}

// Factory function to create a new instance of S3Service with an optional bucket name.
export const S3ServiceInit = (bucketName?: string): S3Service => new S3Service(bucketName);

// Default singleton instance of S3Service, sufficient across the application.
export default new S3Service();
