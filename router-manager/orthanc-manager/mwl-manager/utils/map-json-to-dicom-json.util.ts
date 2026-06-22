/**
 * @file  [map-json-to-dicom-json.util.ts]
 * @description To retrieve data from db to create worklist files.
 * @author Quest-Global
 */

import { ENVIRONMENT } from '../../../configuration-manager';
import { WorklistQueueItem } from '../../../models-manager/worklist.model';
import { loggerService } from '../../../utilities';
import { formatAge, formatDateToDA, formatDateToDT, formatDicomName, formatPatientSex, formatTimeToTM, isValidDateFormat } from '../../../utilities/dicom-formatting';
import { generateDicomUid } from '../../utils/generate-dicom-uid.util';

/**
 * Maps raw JSON data into a DICOM JSON dataset, following appropriate VRs (Value Representations)
 * for use in DICOM worklist processing.
 *
 * @param {any} jsonData - non-Dicom JSON data.
 * @returns {any} - A properly formatted DICOM JSON dataset.
 *
 */
export const mapJsonToDicomJson = (jsonData: WorklistQueueItem) => {

    const requiredFields: (keyof WorklistQueueItem)[] = ['patient_name', 'modality', 'study_date', 'study_description', 'ascension_number'];
    const missingFields = requiredFields.filter((field) => {
        const value = String(jsonData[field] ?? '').trim();
        if (field === 'study_date') {
            return value === '' || value.toLowerCase() === 'null' || !isValidDateFormat(jsonData.study_date);
        }
        return value === '' || value.toLowerCase() === 'null';
    });
    if (missingFields.length) {
        loggerService.warn(
            `[mapJsonToDicomJson]: Missing or invalid required field(s): ${missingFields.join(', ')} for worklist item with id: ${jsonData.id}${jsonData.patient_name ? ` ~ ${jsonData.patient_name}` : ''}. Skipping this item.`,
        );
        return null;
    }
    const normalizedAccessionNumber = String(jsonData.ascension_number).trim();
    const formattedSex = formatPatientSex(jsonData.patient_sex);

    const dicomJson: any = {
        '00080005': { 'vr': 'CS', 'Value': ['ISO_IR 100'] },                                        // Character Set
        '00080020': { 'vr': 'DA', 'Value': [formatDateToDA(jsonData.study_date)] },                 // Study Date
        '0008002A': { 'vr': 'DT', 'Value': [formatDateToDT(jsonData.study_date)] },                 // Study Date and Time
        '00080050': { 'vr': 'SH', 'Value': [`${normalizedAccessionNumber}`] },                                         // Accession Number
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
        '00100030': { 'vr': 'DA', 'Value': [formatDateToDA(jsonData.patient_meta?.dob, false)]},                         // DOB
        '00100040': { 'vr': 'CS', 'Value': formattedSex ? [formattedSex] : [] },                    // Patient Sex
        '00101010': { 'vr': 'AS', 'Value': [formatAge(jsonData.patient_age)] },                     // Patient Age
        '001021D0': { 'vr': 'DA', 'Value': [formatDateToDA(jsonData.patient_meta?.menstrual_period, false)]},            // Last Menstrual Period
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
    } else {
        dicomJson['0020000D'] = {vr: 'UI',Value: [generateDicomUid()] };
    }
    return dicomJson;
};
