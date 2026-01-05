import { ReportResponseItem } from '../../../modelsManager/report-payload.modal';
import { formatDateToDA, formatDicomName } from '../../../utilities/dicom-formatting';

export const mapJsonToEncapsulatedDicom = (
    studyJson: ReportResponseItem,
    versionNumber: number,
    content: Uint8Array | string,
    mimeType: 'application/pdf' | 'text/html',
    studyInstanceUid: string,
    sopInstanceUid: string,
    seriesInstanceUid: string,
) => {
    let binaryContent: number[];

    // ---------- Encapsulated Content ----------
    if (mimeType === 'application/pdf') {
        // Convert to Uint8Array
        let bytes = content instanceof Uint8Array ? content : new TextEncoder().encode(content);

        // Pad to even length for OW
        if (bytes.length % 2 !== 0) bytes = Uint8Array.from([...bytes, 0]);

        // Convert to 16-bit words
        binaryContent = Array.from(new Uint16Array(bytes.buffer));
    } else {
        // HTML/Text → OB, 8-bit bytes
        const bytes = content instanceof Uint8Array ? content : new TextEncoder().encode(content);
        binaryContent = Array.from(bytes);
    }

    return {
        // SOP Common
        '00080016': {
            vr: 'UI',
            Value: [
                mimeType === 'application/pdf'
                    ? '1.2.840.10008.5.1.4.1.1.104.1' // Encapsulated PDF
                    : '1.2.840.10008.5.1.4.1.1.104.2', // Encapsulated CDA/Text
            ],
        },
        '00080018': { vr: 'UI', Value: [sopInstanceUid] },

        // Study / Series
        '0020000D': { vr: 'UI', Value: [studyInstanceUid] }, // Study Instance UID
        '0020000E': { vr: 'UI', Value: [seriesInstanceUid] }, // Series Instance UID
        '00080060': { vr: 'CS', Value: ['DOC'] }, // Modality
        '00200011': { vr: 'IS', Value: [mimeType === 'application/pdf' ? '1' : '2'] }, // Series Number
        '00200013': { vr: 'IS', Value: [String(versionNumber ?? 1)] }, // Instance Number

        // Patient
        '00100010': {
            vr: 'PN',
            Value: [{ Alphabetic: toAscii(formatDicomName(studyJson.patientName ?? 'Anonymous')) }],
        },
        '00100020': { vr: 'LO', Value: [studyJson.patientId ?? ''] },

        // Study
        '00080020': { vr: 'DA', Value: [formatDateToDA(studyJson.studyDate ?? '')] },
        '00081030': { vr: 'LO', Value: [toAscii(studyJson.studyDescription ?? '')] },

        // Encapsulated Document
        '00420010': {
            vr: 'ST',
            Value: [`Report (${mimeType === 'application/pdf' ? 'PDF Report' : 'HTML Report'})`],
        },
        '00420012': { vr: 'LO', Value: [mimeType] },
        '00420011': {
            vr: mimeType === 'application/pdf' ? 'OW' : 'OB',
            Value: binaryContent, // number[] for dump2dcm
        },
    };
};

function toAscii(value?: string): string {
    if (!value) return '';
    const normalized = value.normalize('NFKD');
    return Array.from(normalized)
        .filter((ch) => ch.charCodeAt(0) >= 0x20 && ch.charCodeAt(0) <= 0x7e)
        .join('');
}
