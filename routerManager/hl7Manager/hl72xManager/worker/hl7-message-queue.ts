/**
 * @file hl7_message_queue.ts
 * @description HL7 MessageQueue using shared Persistent queue implementation.
 * @author Quest-Global
 */

import { Message } from 'node-hl7-client';
import { CONSTANT, loggerService } from '../../../utilities';
import { PersistentQueue } from '../../../dbManager/utilities';
import { SenderConfig } from '../../../modelsManager';
import config from '../../../configurationManager/config.json';
import { getProcessorByVersion } from '../utils/getProcessorByVersion';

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
        const senderConfigs: SenderConfig[] = config as any;

        try {
            const parsedMessage = new Message({ text: rawMessage });
            const hl7Version: string = parsedMessage.get(HEADER.VERSION).toString();
            const hl7processor = getProcessorByVersion(hl7Version);

            const originalSendingApp: string = parsedMessage.get(HEADER.SENDING_APP)?.toString() ?? '';
            const originalSendingFac: string = parsedMessage.get(HEADER.SENDING_FACILITY)?.toString() ?? '';

            const senderConfig = senderConfigs.find(
                (cfg) =>
                    cfg.sendingApplication === originalSendingApp &&
                    cfg.sendingFacility === originalSendingFac
            );

            loggerService.info('\nWorker: Processing HL7 message in queue.');

            if (senderConfig) {
                await hl7processor.processMessage(parsedMessage);
                loggerService.info(
                    `Worker: Processed HL7 message (${originalSendingApp}/${originalSendingFac}) v${hl7Version}`
                );
            } else {
                loggerService.warn(
                    `Worker: No matching sender config for ${originalSendingApp}/${originalSendingFac}`
                );
            }
        } catch (error: any) {
            loggerService.error(`HL7 handle() failed: ${error?.message}`);
            throw error;
        }
    }
}

export default new HL7MessageQueue();
