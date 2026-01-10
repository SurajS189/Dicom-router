/**
 * @file  [mapJsonToDicomJson.util.ts]
 * @description To retrive data from db to create worklist files.
 * @author Quest-Global
 */

import { ENVIRONMENT } from '../../../configurationManager';

// Formats a full name string into DICOM Person Name (PN) format: Family^Given^Middle.
function formatDicomName(name: string): string {
    if (!name || typeof name !== 'string') {
        return '';
    }
    const parts = name.trim().split(/\s+/);
    const givenName = parts[0] || '';
    const middleName = parts[1] || '';
    const familyName = parts.slice(2).join(' ') || '';

    if (parts.length === 1) {
        // Only given name
        return parts[0];
    }

    // Return in DICOM PN format: Family^Given^Middle
    return `${familyName}^${givenName}^${middleName}`;
}

// To convert the date present in db to the VR (value representation) of DA (Date format: YYYYMMDD)
function formatDateToDA(dateString: string): string {
    if (!dateString) return '';

    const date = new Date(dateString);
    if (isNaN(date.getTime())) return '';

    return date.toISOString().slice(0, 10).replace(/-/g, '');
}

// To convert the date present in db to the VR (value representation) of TM (Time format: HHMMSS)
function formatTimeToTM(dateString: string): string {
    const date = new Date(dateString);
    return `${String(date.getHours()).padStart(2, '0')}${String(date.getMinutes()).padStart(2, '0')}${String(date.getSeconds()).padStart(2, '0')}`;
}

function formatAge(ageStr: string): string {
    const age = parseInt(ageStr, 10);
    return `${String(age).padStart(3, '0')}Y`;
}

/**
 * Maps raw JSON data into a DICOM JSON dataset, following appropriate VRs (Value Representations)
 * for use in DICOM worklist processing.
 *
 * @param {any} jsonData - non-Dicom JSON data.
 * @returns {any} - A properly formatted DICOM JSON dataset.
 *
 */
export const mapJsonToDicomJson = (jsonData: any) => {

    const dicomJson: any = {
        '00080005': { 'vr': 'CS', 'Value': ['ISO_IR 100'] },                                        // Character Set
        '00080020': { 'vr': 'DA', 'Value': [formatDateToDA(jsonData.study_date)] },                 // Study Date
        '00080050': { 'vr': 'SH', 'Value': [`SparkID_${jsonData.id}_${jsonData.ascension_number}`] },                                         // Accession Number
        '00080060': { 'vr': 'CS', 'Value': [jsonData.modality] },                                   // Modality (top-level)
        '00081030': { 'vr': 'LO', 'Value': [jsonData.study_description] },                          // Study Description
        '00321060': { 'vr': 'LO', 'Value': [jsonData.study_description] },
        '00081050': {
            'vr': 'PN', 'Value': [
                { 'Alphabetic': formatDicomName(jsonData.reporting_doctor) }
            ]
        },                                                                                          // Reporting Doctor
        '00080080': { 'vr': 'LO', 'Value': [jsonData.institution_name || ''] },                     // Institution Name
        '00100010': {
            'vr': 'PN', 'Value': [
                { 'Alphabetic': formatDicomName(jsonData.patient_name) }
            ]
        },                                                                                          // Patient Name
        '00100020': { 'vr': 'LO', 'Value': [jsonData.patient_id] },                                 // Patient ID
        '00100040': { 'vr': 'CS', 'Value': [jsonData.patient_sex] },                                // Patient Sex
        '00101010': { 'vr': 'AS', 'Value': [formatAge(jsonData.patient_age)] },                     // Patient Age
        '00200010': { 'vr': 'SH', 'Value': [jsonData.study_number] },                               // Study ID
        '00080090': { 'vr': 'LO', 'Value': [jsonData.referring_physician] },                        // Referring Physician
        '00400100': {
            'vr': 'SQ',
            'Value': [
                {
                    '00080060': { 'vr': 'CS', 'Value': [jsonData.modality] },                          // Modality inside step
                    '00400002': { 'vr': 'DA', 'Value': [formatDateToDA(jsonData.created_at)] },       // SPS Start Date
                    '00400003': { 'vr': 'TM', 'Value': [formatTimeToTM(jsonData.created_at)] }        // SPS Start Time
                }
            ]
        }
    };

    // Conditionally attach Study Instance UID
    if (ENVIRONMENT.CREATE_WL_WITH_WORKLIST_ID) {
        dicomJson['0020000D'] = {vr: 'UI',Value: [jsonData.id] };                                   // Study Instance UID
    }
    return dicomJson;
};
