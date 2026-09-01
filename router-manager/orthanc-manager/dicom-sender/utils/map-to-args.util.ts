import { formatDateToDA, formatDicomName } from '../../../utilities/dicom-formatting';
import { ReportResponseItem } from '../../../models-manager/report-payload.modal';

export interface EncapsulatedKArgsInput {
    payload: ReportResponseItem;
    /** DICOM PatientID of the study this report belongs to, not an internal id. */
    patientId: string;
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
        patientId,
        instanceNumber,
        studyInstanceUid,
        seriesInstanceUid,
        sopInstanceUid,
        documentTitle,
        mimeType,
        modality = 'DOC',
    } = input;

    const args: string[] = [];

    const patientName = formatDicomName(payload.patientName ?? 'Anonymous');
    const studyDate = formatDateToDA(payload.studyDate ?? '');

    // Patient
    pushK(args, 'PatientName', patientName);
    pushK(args, 'PatientID', patientId);

    // Study
    pushK(args, 'StudyInstanceUID', studyInstanceUid);
    if (studyDate) pushK(args, 'StudyDate', studyDate);
    pushK(args, 'StudyDescription', toAscii(payload.studyDescription ?? ''));

    // Series
    pushK(args, 'SeriesInstanceUID', seriesInstanceUid);
    pushK(args, 'SeriesNumber', '1');

    // Instance
    pushK(args, 'SOPClassUID', '1.2.840.10008.5.1.4.1.1.104.1');
    pushK(args, 'SOPInstanceUID', sopInstanceUid);
    pushK(args, 'InstanceNumber', String(instanceNumber));

    // Document
    pushK(args, 'Modality', modality);
    pushK(args, 'DocumentTitle', toAscii(documentTitle).slice(0, 64));
    pushK(args, 'MIMETypeOfEncapsulatedDocument', mimeType);

    return args;
}

export function toAscii(value?: string): string {
    if (!value) return '';
    const normalized = value.normalize('NFKD');
    return Array.from(normalized)
        .filter((ch) => ch.charCodeAt(0) >= 0x20 && ch.charCodeAt(0) <= 0x7e)
        .join('');
}

function pushK(args: string[], tag: string, value: string) {
    args.push('-k', `${tag}=${value}`);
}
