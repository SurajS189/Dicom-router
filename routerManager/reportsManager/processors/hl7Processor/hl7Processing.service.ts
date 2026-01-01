import { handleMDM_T02 } from '../../../hl7Manager/hl72xManager/processor/v2_6/messageBuilders/messageType_MDM/event_MDM_T02/handleMDM_T02';
import { ConfigurationDestination, ConfigurationSource, HL7Destination } from '../../../modelsManager/configuration-service.model';
import { ReportResponseItem } from '../../../modelsManager/report-payload.modal';
import { loggerService } from '../../../utilities';
import { hl7SenderQueue } from '../../queues/hl7-sender.queue';

export async function processHL7Report(payload: ReportResponseItem, source: ConfigurationSource, destinations: ConfigurationDestination[]): Promise<void> {
    const hl7TargetMap = new Map<string, HL7Destination>();

    // Source may itself be an HL7 endpoint
    if (source.TYPE === 'HL7' && source.IP && source.PORT) {
        const key = `${source.IP}:${source.PORT}:${source.SENDING_APPLICATION}:${source.SENDING_FACILITY}`;
        hl7TargetMap.set(key, {
            IP: source.IP,
            PORT: Number(source.PORT),
            TYPE: 'HL7',
            RECEIVING_APPLICATION: source.SENDING_APPLICATION,
            RECEIVING_FACILITY: source.SENDING_FACILITY,
        });
    }

    // Collect HL7 destinations
    destinations.forEach((d) => {
        if (d.TYPE === 'HL7' && d.IP && d.PORT) {
            const key = `${d.IP}:${d.PORT}:${d.RECEIVING_APPLICATION}:${d.RECEIVING_FACILITY}`;
            hl7TargetMap.set(key, d);
        }
    });

    const hl7Targets = Array.from(hl7TargetMap.values());

    if (hl7Targets.length === 0) {
        loggerService.info(`No HL7 processing needed for report id: ${payload.id}`);
        return;
    }

    for (const target of hl7Targets) {
        try {
            loggerService.warn(`Targets for HL7 MDM_T02 message: ${JSON.stringify(target)}`);

            if (!target.IP || !target.PORT) {
                loggerService.error(`Target IP or PORT is missing for HL7 destination: ${JSON.stringify(target)}`);
                continue;
            }

            // Resolve sender metadata (source may not be HL7)
            const sendingApplication = 'IXC_ROUTER_APP';
            const sendingFacility = 'IXC_ROUTER_FACILITY';

            const hl7Message = await handleMDM_T02(payload, {
                sendingApplication,
                sendingFacility,
                receivingApplication: target.RECEIVING_APPLICATION,
                receivingFacility: target.RECEIVING_FACILITY,
            });

            loggerService.warn(`Prepared HL7 MDM_T02 message.`);

            if (!hl7Message) {
                loggerService.error(`Failed to build HL7 MDM_T02 message for report id: ${payload.id} for target ${target.IP}:${target.PORT}`);
                continue;
            }

            // Enqueue the HL7 message for sending
            const payloadToSend = {
                id: payload.id,
                message: hl7Message.toString(),
                ip: target.IP,
                port: target.PORT,
            };

            const modality = payload?.modality?.toUpperCase() ?? '';
            const priority = modality.includes('US') ? 2 : 0;

            await hl7SenderQueue.enqueue(payloadToSend, priority);

            const endpoint = `${target.IP}:${target.PORT}`;
            loggerService.info(`Report id ${payload.id} queued to HL7 sender queue for ${endpoint}`);
        } catch (error) {
            loggerService.error(`Failed to queue report id ${payload.id} via HL7 to ${target.IP}:${target.PORT}: ${(error as Error).message}`);
        }
    }
    return;
}
