import { ENVIRONMENT } from '../../../configuration-manager';
import { handleORU_R01 } from '../../../hl7-manager/hl7-2x-manager/processor/v2_6/message-builders/message-type-oru/event-oru-r01/handle-oru-r01';
import { sendHL7MessageDirectly } from '../../../hl7-manager/hl7-2x-manager/worker/hl7-message-sender';
import { HL7ProcessingResult, HL7Target } from '../../../models-manager';
import { ConfigurationDestination, ConfigurationSource } from '../../../models-manager/configuration-service.model';
import { ReportResponseItem } from '../../../models-manager/report-payload.modal';
import { loggerService } from '../../../utilities';

export async function processHL7Report(payload: ReportResponseItem, source: ConfigurationSource, destinations: ConfigurationDestination[]): Promise<HL7ProcessingResult | null> {
    const hl7TargetMap = new Map<string, HL7Target>();

    // Source may itself be an HL7 endpoint
    if (source.TYPE === 'HL7' && source.UNIQUE_SOURCE_ID && source.IP && source.PORT) {
        const key = `${source.IP}:${source.PORT}:${source.SENDING_APPLICATION}:${source.SENDING_FACILITY}`;
        hl7TargetMap.set(key, {
            ID: source.UNIQUE_SOURCE_ID,
            IP: source.IP,
            PORT: Number(source.PORT),
            RECEIVING_APPLICATION: source.SENDING_APPLICATION,
            RECEIVING_FACILITY: source.SENDING_FACILITY,
        });
    }

    // Collect HL7 destinations
    destinations.forEach((d) => {
        if (d.TYPE === 'HL7' && d.DEST_ID && d.IP && d.PORT) {
            const key = `${d.IP}:${d.PORT}:${d.RECEIVING_APPLICATION}:${d.RECEIVING_FACILITY}`;
            hl7TargetMap.set(key, {
                ID: d.DEST_ID,
                IP: d.IP,
                PORT: Number(d.PORT),
                RECEIVING_APPLICATION: d.RECEIVING_APPLICATION,
                RECEIVING_FACILITY: d.RECEIVING_FACILITY,
            });
        }
    });

    const hl7Targets = Array.from(hl7TargetMap.values());

    if (hl7Targets.length === 0) {
        loggerService.info(`No HL7 processing needed for report id: ${payload.id}.`);
        return null;
    }

    const sentTo: string[] = [];

    for (const target of hl7Targets) {
        try {
            loggerService.warn(`Targets for HL7 ORU_R01 message: ${JSON.stringify(target)}`);

            if (!target.IP || !target.PORT) {
                loggerService.error(`Target IP or PORT is missing for HL7 destination: ${JSON.stringify(target)}`);
                continue;
            }

            // Resolve sender metadata (source may not be HL7)
            const sendingApplication = ENVIRONMENT.REPORT_SENDING_APPLICATION;
            const sendingFacility = ENVIRONMENT.REPORT_SENDING_FACILITY;

            const hl7Message = await handleORU_R01(payload, {
                sendingApplication,
                sendingFacility,
                receivingApplication: target.RECEIVING_APPLICATION,
                receivingFacility: target.RECEIVING_FACILITY,
            });

            loggerService.warn(`Prepared HL7 ORU_R01 message.`);

            if (!hl7Message) {
                loggerService.error(`Failed to build HL7 ORU_R01 message for report to target ${target.ID} for target ${target.IP}:${target.PORT}`);
                continue;
            }

            // Enqueue the HL7 message for sending
            const payloadToSend = {
                ID: payload.id,
                MESSAGE: hl7Message.toString(),
                IP: target.IP,
                PORT: target.PORT,
            };

            await sendHL7MessageDirectly(payloadToSend);

            // If no error thrown, ACK handling already succeeded
            if (target.ID) {
                sentTo.push(target.ID);
                loggerService.info(`Report id ${target.ID} sent via HL7 to ${target.IP}:${target.PORT}`);
            }

        } catch (error) {
            loggerService.error(`Failed to send report to target ${target.ID} via HL7 to ${target.IP}:${target.PORT}: ${(error as Error).message}`);
        }
    }
    return { sentTo };
}
