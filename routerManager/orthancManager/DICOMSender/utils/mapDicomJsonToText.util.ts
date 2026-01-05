import { DicomJson } from '../../../modelsManager/dicom-send.model';

/**
 * Serialize DICOM JSON to DCMTK ASCII dump format.
 */
export function serializeDicomJsonToDumpTxt(dicomJson: DicomJson, maxPreviewLength: number = Infinity): string {
    const lines: string[] = [];

    for (const tag of Object.keys(dicomJson)) {
        const { vr, Value } = dicomJson[tag];
        const tagFormatted = `(${tag.slice(0, 4)},${tag.slice(4, 8)})`;

        if (!Value || Value.length === 0) {
            lines.push(`${tagFormatted} ${vr}`);
            continue;
        }

        // Binary VRs (OW / OB)
        if (vr === 'OW' || vr === 'OB') {
            const isOW = vr === 'OW';
            const items: number[] = Value as number[];

            if (items.length === 0) {
                lines.push(`${tagFormatted} ${vr} []`);
                continue;
            }

            // Show only first few items
            const preview = items.slice(0, maxPreviewLength);
            const hexPreview = isOW
                ? preview.map(n => n.toString(16).padStart(4, '0')).join(' ')
                : preview.map(n => n.toString(16).padStart(2, '0')).join(' ');

            lines.push(`${tagFormatted} ${vr} [${hexPreview}${items.length > maxPreviewLength ? ' ...' : ''}]`);
            continue;
        }

        // Person Name
        if (vr === 'PN' && typeof Value[0] === 'object') {
            const { Alphabetic = '' } = Value[0];
            lines.push(`${tagFormatted} ${vr} [${Alphabetic}]`);
            continue;
        }

        // Everything else
        const rendered = Value.map(v => String(v)).join('\\');
        lines.push(`${tagFormatted} ${vr} [${rendered}]`);
    }

    return lines.join('\n');
}
