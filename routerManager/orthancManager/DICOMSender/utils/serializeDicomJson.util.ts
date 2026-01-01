const dcmjs = require('dcmjs');
const { DicomDict } = dcmjs.data;

export function serializeDicomJson(dicomJson: Record<string, any>): Uint8Array {
    // Build File Meta Information (Part 10)
    const meta = {
        '00020001': { vr: 'OB', Value: [new Uint8Array([0x00, 0x01])] },
        '00020002': dicomJson['00080016'], // MediaStorageSOPClassUID
        '00020003': dicomJson['00080018'], // MediaStorageSOPInstanceUID
        '00020010': { vr: 'UI', Value: ['1.2.840.10008.1.2.1'] }, // Explicit VR Little Endian
        '00020012': { vr: 'UI', Value: ['1.2.826.0.1.3680043.10.999'] },
    };

    const dicomDict = new DicomDict(meta);
    dicomDict.dict = dicomJson;

    return new Uint8Array(dicomDict.write());
}
