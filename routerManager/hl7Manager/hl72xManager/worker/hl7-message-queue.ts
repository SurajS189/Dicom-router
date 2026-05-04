/**
 * @file hl7_message_queue.ts
 * @description HL7 MessageQueue using shared Persistent queue implementation.
 * @author Quest-Global
 */

import { Message } from 'node-hl7-client';
import { CONSTANT, loggerService } from '../../../utilities';
import { PersistentQueue } from '../../../db-manager/utilities';
import { getProcessorByVersion } from '../utils/getProcessorByVersion';
import { ENVIRONMENT } from '../../../configuration-manager';

const HEADER = CONSTANT.HL7.MESSAGE_HEADER;

class HL7MessageQueue extends PersistentQueue<string> {
    constructor() {
        super('HL7-Message-Queue');
    }

    /**
     * This method is automatically invoked by the underlying `p-queue` executor when
     * a new HL7 message is ready to be processed.
     *
     * @param rawMessage - The raw HL7 message string.
     *
     * @returns A promise that resolves once the HL7 message has been fully processed.
     */
    async handle(rawMessage: string) {

        try {
            loggerService.info(`Worker: HL7MessageQueue handle() called with rawmessage: ${rawMessage}`);
            const parsedMessage = new Message({ text: rawMessage });
            const hl7Version: string = parsedMessage.get(HEADER.VERSION).toString();
            const hl7processor = getProcessorByVersion(hl7Version);

            const originalSendingApp: string = parsedMessage.get(HEADER.SENDING_APP)?.toString() ?? '';
            const originalSendingFac: string = parsedMessage.get(HEADER.SENDING_FACILITY)?.toString() ?? '';

            const configSvc = ENVIRONMENT.CONFIGURATION_SERVICE;
            const hl7Sources = (configSvc?.SOURCES || []).filter(
                (src: any) => src.TYPE === 'HL7'
            );

            const matchedSource = hl7Sources.find(
                (src: any) =>
                    src.SENDING_APPLICATION === originalSendingApp &&
                    src.SENDING_FACILITY === originalSendingFac
            );

            loggerService.info('\nWorker: Processing HL7 message in queue.');

            if (matchedSource) {
                await hl7processor.processMessage(parsedMessage);
                loggerService.info(
                    `Worker: Processed HL7 message (${originalSendingApp}/${originalSendingFac}) v${hl7Version}`
                );
            } else {
                loggerService.info(
                    `Worker: No matching source found for hl7 in CONFIGURATION_SERVICE for ${originalSendingApp}/${originalSendingFac}`
                );
            }
        } catch (error: any) {
            loggerService.error(`HL7 handle() failed: ${error?.message}`);
            throw error;
        }
    }
}

export default new HL7MessageQueue();
