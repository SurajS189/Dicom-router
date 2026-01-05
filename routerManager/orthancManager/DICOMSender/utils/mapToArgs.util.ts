import { formatDateToDA, formatDicomName } from '../../../utilities/dicom-formatting';
import { ReportResponseItem } from '../../../modelsManager/report-payload.modal';

export interface EncapsulatedKArgsInput {
    payload: ReportResponseItem;
    instanceNumber: number;
    studyInstanceUid: string;
    seriesInstanceUid: string;
    sopInstanceUid: string;
    documentTitle: string;
    mimeType: string;
    modality?: string;
}

export function buildEncapsulatedDocumentKArgs(input: EncapsulatedKArgsInput): string[] {
    const {
        payload,
        instanceNumber,
        studyInstanceUid,
        seriesInstanceUid,
        sopInstanceUid,
        documentTitle,
        mimeType,
        modality = 'DOC',
    } = input;

    const patientName = formatDicomName(payload.patientName ?? 'Anonymous');

    return [
        // Patient
        '-k',
        `PatientName=${patientName}`,
        '-k',
        `PatientID=${payload.patientId ?? ''}`,

        // Study
        '-k',
        `StudyInstanceUID=${studyInstanceUid}`,
        '-k',
        `StudyDate=${formatDateToDA(payload.studyDate ?? '')}`,
        '-k',
        `StudyDescription=${toAscii(payload.studyDescription ?? '')}`,

        // Series
        '-k',
        `SeriesInstanceUID=${seriesInstanceUid}`,
        '-k',
        `SeriesNumber=1`,

        // Instance
        '-k',
        `SOPInstanceUID=${sopInstanceUid}`,
        '-k',
        `InstanceNumber=${instanceNumber}`,

        // Document
        '-k',
        `Modality=${modality}`,
        '-k',
        `DocumentTitle=${documentTitle}`,
        '-k',
        `MIMETypeOfEncapsulatedDocument=${mimeType}`,
    ];
}

export function toAscii(value?: string): string {
    if (!value) return '';
    const normalized = value.normalize('NFKD');
    return Array.from(normalized)
        .filter((ch) => ch.charCodeAt(0) >= 0x20 && ch.charCodeAt(0) <= 0x7e)
        .join('');
}
