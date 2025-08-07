/**
 * @file  [dicomJson.type.ts]
 * @description The type for the dicomJson [Structure is defined at https://dicom.nema.org/medical/dicom/current/output/chtml/part18/sect_F.2.2.html]
 * @author Quest-Global  
 */

export interface DicomJsonElement {
  vr: VR;
  Value?: DicomJsonValue[];
  BulkDataURI?: string;
}

export type VR = string;

export type DicomJsonValue = 
  | string
  | number
  | boolean
  | DicomPersonName
  | DicomSequenceItem;

export interface DicomPersonName {
  Alphabetic?: string;
  Ideographic?: string;
  Phonetic?: string;
}

export interface DicomSequenceItem {
  [tag: string]: DicomJsonElement;
}

export interface DicomJsonDataset {
  [tag: string]: DicomJsonElement;
}