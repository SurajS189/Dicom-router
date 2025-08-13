/**
 * @file  file-object.model.ts
 * @description Defines the File object type representing s3 files.
 * @author Quest-Global  
 */

import { Readable } from 'stream';

export type FileObject = {
    name: string;
    data: Buffer | Uint8Array | Blob | string | Readable;
}
