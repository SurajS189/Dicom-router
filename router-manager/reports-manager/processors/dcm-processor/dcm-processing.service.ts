import { ReportResponseItem } from '../../../models-manager/report-payload.modal';
import { loggerService } from '../../../utilities';
import { ConfigurationDestination, ConfigurationSource } from '../../../models-manager/configuration-service.model';
import { DICOMSender } from '../../../orthanc-manager/dicom-sender/send-dicom';
import { DCMProcessingResult, DCMSentTarget, DCMTarget } from '../../../models-manager/dicom-send.model';

export async function processDCMReport(payload: ReportResponseItem, source: ConfigurationSource, destinations: ConfigurationDestination[]): Promise<DCMProcessingResult | null> {
    const dicomTargetMap = new Map<string, DCMTarget>();

    // Check if source is DICOM
    if (source.TYPE === 'DICOM_NODE' && source.IP && source.PORT && source.AE_TITLE) {
        const key = `${source.IP}|${source.PORT}|${source.AE_TITLE}`;
        dicomTargetMap.set(key, {
            ID: source.UNIQUE_SOURCE_ID || '',
            IP: source.IP,
            PORT: source.PORT,
            AE_TITLE: source.AE_TITLE,
        });
    }

    // Check destinations for DICOM nodes
    destinations.forEach((d) => {
        if (d.TYPE === 'DICOM_NODE' && d.IP && d.PORT && d.AE_TITLE) {
            const key = `${d.IP}|${d.PORT}|${d.AE_TITLE}`;
            dicomTargetMap.set(key, {
                ID: d.DEST_ID || '',
                IP: d.IP,
                PORT: d.PORT,
                AE_TITLE: d.AE_TITLE,
            });
        }
    });

    const dicomTargets = Array.from(dicomTargetMap.values());

    if (dicomTargets.length === 0) {
        loggerService.info(`No DICOM processing needed for report id: ${payload.id}`);
        return null;
    }

    loggerService.info(`DICOM processing started for report id: ${payload.id}, StudyNumber: ${payload.studyNumber}`);

    const sentTo: DCMSentTarget[] = [];

    for (const target of dicomTargets) {
        try {
            const result = await DICOMSender.sendDCM({
                payload,
                targetIp: target.IP,
                targetPort: target.PORT,
                targetAETitle: target.AE_TITLE,
            });

            if (result.sent.pdf || result.sent.html) {
                sentTo.push({
                    ...target,
                    sent: result.sent,
                });
            }

            loggerService.info(`Report id ${payload.id} sent to DICOM node ${target.IP}:${target.PORT}`);
        } catch (error) {
            loggerService.error(`Failed to send report id ${payload.id} to DICOM node ${target.IP}:${target.PORT}. Error: ${(error as Error).message}`);
        }
    }

    return { sentTo };
}
