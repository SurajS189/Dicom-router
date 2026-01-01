import { ReportResponseItem } from '../../../modelsManager/report-payload.modal';
import { formatDateToDA, formatDicomName } from '../../../utilities/dicom-formatting';


export const mapJsonToEncapsulatedPdfDicom = (
    studyJson: ReportResponseItem,
    version: any,
    pdfBinary: Uint8Array,
    studyInstanceUid: string,
    sopInstanceUid: string,
    seriesInstanceUid: string
) => {

    return {
        // SOP Common
        '00080016': { vr: 'UI', Value: ['1.2.840.10008.5.1.4.1.1.104.1'] }, // Encapsulated PDF
        '00080018': { vr: 'UI', Value: [sopInstanceUid] },

        // Study / Series
        '0020000D': { vr: 'UI', Value: [studyInstanceUid] },                   // Study Instance UID
        '0020000E': { vr: 'UI', Value: [seriesInstanceUid] },              // Series Instance UID
        '00080060': { vr: 'CS', Value: ['DOC'] },                          // Modality
        '00200011': { vr: 'IS', Value: ['1'] },                            // Series Number
        '00200013': { vr: 'IS', Value: [String(version.versionNumber)] }, // Instance Number

        // Patient
        '00100010': {
            vr: 'PN',
            Value: [{ Alphabetic: formatDicomName(studyJson.patientName ?? 'unnamed') }]
        },
        '00100020': { vr: 'LO', Value: [studyJson.patientId] },

        // Study
        '00080020': { vr: 'DA', Value: [formatDateToDA(studyJson.studyDate ?? '')] },
        '00081030': { vr: 'LO', Value: [studyJson.studyDescription] },

        // Encapsulated Document
        '00420010': { vr: 'ST', Value: ['Report (PDF)'] },       // Document Title
        '00420012': { vr: 'LO', Value: ['application/pdf'] },              // MIME Type
        '00420011': { vr: 'OW', Value: [pdfBinary] }                  // PDF bytes
    };
};


export const mapJsonToEncapsulatedHtmlDicom = (
    studyJson: ReportResponseItem,
    version: any,
    htmlText: string,
    studyInstanceUid: string,
    sopInstanceUid: string,
    seriesInstanceUid: string
) => {

    return {
        // SOP Common
        '00080016': { vr: 'UI', Value: ['1.2.840.10008.5.1.4.1.1.104.2'] }, // Encapsulated CDA/Text
        '00080018': { vr: 'UI', Value: [sopInstanceUid] },

        // Study / Series
        '0020000D': { vr: 'UI', Value: [studyInstanceUid] },
        '0020000E': { vr: 'UI', Value: [seriesInstanceUid] },
        '00080060': { vr: 'CS', Value: ['DOC'] },
        '00200011': { vr: 'IS', Value: ['2'] },
        '00200013': { vr: 'IS', Value: [String(version.versionNumber)] },

        // Patient
        '00100010': {
            vr: 'PN',
            Value: [{ Alphabetic: formatDicomName(studyJson.patientName ?? 'unnamed') }]
        },
        '00100020': { vr: 'LO', Value: [studyJson.patientId] },

        // Study
        '00080020': { vr: 'DA', Value: [formatDateToDA(studyJson.studyDate ?? '')] },
        '00081030': { vr: 'LO', Value: [studyJson.studyDescription] },

        // Encapsulated Document
        '00420010': { vr: 'ST', Value: ['Report (HTML)'] },
        '00420012': { vr: 'LO', Value: ['text/xml'] },
        '00420011': {
            vr: 'OW',
            Value: [new TextEncoder().encode('<html><body><p>Test report</p></body></html>')]
        }
    };
};

