/**
 * @file message_processor_worker.ts
 * @description HL7 message queue worker
 * @author Quest
 */

import { Message } from 'node-hl7-client';
import HL7MessageQueue from '../queue/hl7_message_queue';
import { getProcessorByVersion } from '../utils/getProcessorByVersion';
import { CONSTANT, loggerService } from '../../../utilities';
import { MLLPCodec } from 'node-hl7-server';
import config from '../../../configurationManager/config.json';
import { MessageQueueItem, SenderConfig } from '../../../modelsManager';
import { inspect } from 'util';

loggerService.info(`Worker: Message processor worker started. Checking queue every ${CONSTANT.HL7.PROCESS_INTERVAL_MS} ms.`);

const HEADER = CONSTANT.HL7.MESSAGE_HEADER;
const {ACK_STATUS} = CONSTANT.HL7;

/**
 * Processing message from message queue.
 *
 */
async function processNextMessage(): Promise<void> {
    const senderConfigs: SenderConfig[] = config as any;
    const enqueuedItem = HL7MessageQueue.dequeue();

    if (enqueuedItem) {
        const messageReq: MessageQueueItem = enqueuedItem as MessageQueueItem;
        const parsedMessage: Message = messageReq.message as Message;
        const hl7Version: string = parsedMessage.get(HEADER.VERSION).toString();
        const hl7processor = getProcessorByVersion(hl7Version);

        loggerService.info('\nWorker: Dequeued a message for processing.');

        try {

            const originalSendingApp: string = parsedMessage.get(HEADER.SENDING_APP)?.toString() ?? '';
            const originalSendingFac: string = parsedMessage.get(HEADER.SENDING_FACILITY)?.toString() ?? '';

            const senderConfig = senderConfigs.find(
                (config) =>
                    config.sendingApplication === originalSendingApp &&
          config.sendingFacility === originalSendingFac
            );

            if (senderConfig) {
                const senderIP = senderConfig.IP;
                const senderPort = senderConfig.Port;

                const hl7ResponseToSenderListener = await hl7processor.processMessage(messageReq);

                loggerService.info(
                    `Worker: Found sender config for ${originalSendingApp}/${originalSendingFac}. Sending application response to ${senderIP}:${senderPort}`
                );
                await sendCustomAcknowledgment(messageReq.response_events, hl7ResponseToSenderListener);
                loggerService.info("Worker: Application response (RSP^K22) sent successfully to sender's listener.");
            } else {
                loggerService.warn(`Worker: No matching sender configuration found in config.json for original sender: ${originalSendingApp}/${originalSendingFac}. Cannot send application response.`);
                await sendCustomAcknowledgment(messageReq.response_events, ACK_STATUS.APPLICATION_REJECT);
            }
        } catch (error: any) {
            loggerService.error(`Worker: Error processing message: ${inspect(error)}`);
            await sendCustomAcknowledgment(messageReq.response_events, ACK_STATUS.APPLICATION_REJECT);
        }
    }
}

/**
* Sends an HL7 application response message using node-hl7-client.
* @param responseEvents - The target socket and events (the sender's listener socket and events).
* @param hl7MessageString - The raw HL7 message string to send.
*/
async function sendCustomAcknowledgment(responseEvents: any, hl7MessageString: string | null): Promise<void> {

    if (!responseEvents?._socket || responseEvents._socket.destroyed || !responseEvents._socket.writable) {
        throw new Error('v2.6_Processor: Socket is not available or is closed.');
    }

    // AR = Application Reject
    if (hl7MessageString === ACK_STATUS.APPLICATION_REJECT) {
        loggerService.info('v2.6_Processor: Received REJECT command, sending AR.');
        await responseEvents.sendResponse(ACK_STATUS.APPLICATION_REJECT);
        return;
    }

    // Empty = Application Accept
    if (!hl7MessageString || typeof hl7MessageString !== 'string' || hl7MessageString.trim() === '') {
        loggerService.info('v2.6_Processor: Blank message, sending AA.');
        await responseEvents.sendResponse(ACK_STATUS.APPLICATION_ACCEPT);
        return;
    }

    // Custom Message Path
    loggerService.info('v2.6_Processor: Preparing to send custom HL7 acknowledgment.');
    try {
        const codec = new MLLPCodec();
        codec.sendMessage(responseEvents._socket, hl7MessageString, 'utf-8');
        loggerService.info('v2.6_Processor: Custom HL7 acknowledgment sent.');
    } catch (error) {
        loggerService.error(`v2.6_Processor: Failed to send custom ACK, sending AE fallback: ${inspect(error)}`);
        await responseEvents.sendResponse(ACK_STATUS.APPLICATION_ERROR);
    }
}

setInterval(processNextMessage, CONSTANT.HL7.PROCESS_INTERVAL_MS);

process.on('SIGINT', () => {
    loggerService.info('Worker: Shutting down gracefully...');
});

process.on('uncaughtException', (error) => {
    loggerService.error(`uncaughtException: ${inspect(error)}`);
});
process.on('unhandledRejection', (error) => {
    loggerService.error(`unhandledRejection: ${inspect(error)}`);
});
