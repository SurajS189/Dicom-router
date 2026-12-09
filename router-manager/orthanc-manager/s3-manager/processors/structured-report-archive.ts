import { StableSeriesData } from '../../../models-manager/stable-series.model';

const instanceIdPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{8}){4}$/;
const structuredReportClass = /^1\.2\.840\.10008\.5\.1\.4\.1\.1\.88\.\d+$/;

export async function readStructuredReportArchive(baseUrl: string, series: StableSeriesData): Promise<{ bytes: Buffer; objectId: string } | undefined> {
    const { orthancInstanceId, seriesId } = series;
    // Series ZIPs and old queue records can contain images, even if their modality is reported as SR.
    if (series.event !== 'OnStoredInstance' || !orthancInstanceId || !instanceIdPattern.test(orthancInstanceId)) return undefined;
    const base = baseUrl.replace(/\/$/, '');
    const options = { redirect: 'error', signal: AbortSignal.timeout(30_000) } as const;
    const metadata = await fetch(`${base}/instances/${orthancInstanceId}/simplified-tags`, options);
    if (metadata.status === 404) {
        await metadata.body?.cancel();
        return undefined;
    }
    if (!metadata.ok) {
        await metadata.body?.cancel();
        throw new Error(`Could not verify the DICOM instance (Orthanc HTTP ${metadata.status}).`);
    }
    const tags = await metadata.json();
    const { SOPClassUID, SOPInstanceUID, Modality, SeriesInstanceUID } = tags ?? {};
    if (SeriesInstanceUID !== seriesId || Modality !== 'SR' || typeof SOPClassUID !== 'string' ||
        !structuredReportClass.test(SOPClassUID) || SOPClassUID.endsWith('.88.59') ||
        typeof SOPInstanceUID !== 'string' || SOPInstanceUID.length > 64 || !/^\d+(?:\.\d+)+$/.test(SOPInstanceUID)) return undefined;

    // Ask Orthanc for a ZIP of the verified instance, never the series or an exported ZIP from disk.
    const archive = await fetch(`${base}/tools/create-archive`, {
        ...options,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ Resources: [orthancInstanceId], Synchronous: true }),
    });
    if (!archive.ok || !archive.headers.get('Content-Type')?.toLowerCase().startsWith('application/zip')) {
        await archive.body?.cancel();
        throw new Error(`Orthanc could not create the DICOM SR archive (HTTP ${archive.status}).`);
    }
    // Use a per-instance key so multiple SRs in one series do not replace each other or older image exports.
    return { bytes: Buffer.from(await archive.arrayBuffer()), objectId: SOPInstanceUID };
}
