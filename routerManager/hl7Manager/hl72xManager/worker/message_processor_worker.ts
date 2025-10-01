/**
 * @file message_processor_worker.ts
 * @description HL7 message queue worker
 * @author Quest
 */

import { Message } from 'node-hl7-client';
import HL7MessageQueue from '../queue/hl7_message_queue';
import { getProcessorByVersion } from '../utils/getProcessorByVersion';
import { SenderConfig } from '../../../modelsManager/sender-config.model';
import { CONSTANT } from '../../../utilities';
import { MessageQueueItem } from '../../types/message-queue.model';
import { MLLPCodec } from 'node-hl7-server';
import config from '../../../configurationManager/config.json';

console.log(`Worker: Message processor worker started. Checking queue every ${CONSTANT.HL7.PROCESS_INTERVAL_MS} ms.`);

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

        console.log('\nWorker: Dequeued a message for processing.');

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

                console.log(
                    `Worker: Found sender config for ${originalSendingApp}/${originalSendingFac}. Sending application response to ${senderIP}:${senderPort}`
                );
                await sendCustomAcknowledgment(messageReq.response_events, hl7ResponseToSenderListener);
                console.log("Worker: Application response (RSP^K22) sent successfully to sender's listener.");
            } else {
                console.warn(`Worker: No matching sender configuration found in config.json for original sender: ${originalSendingApp}/${originalSendingFac}. Cannot send application response.`);
                await sendCustomAcknowledgment(messageReq.response_events, ACK_STATUS.APPLICATION_REJECT);
            }
        } catch (error: any) {
            console.error('Worker: Error processing message:', error.message);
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
        console.log('v2.6_Processor: Received REJECT command, sending AR.');
        await responseEvents.sendResponse(ACK_STATUS.APPLICATION_REJECT);
        return;
    }

    // Empty = Application Accept
    if (!hl7MessageString || typeof hl7MessageString !== 'string' || hl7MessageString.trim() === '') {
        console.log('v2.6_Processor: Blank message, sending AA.');
        await responseEvents.sendResponse(ACK_STATUS.APPLICATION_ACCEPT);
        return;
    }

    // Custom Message Path
    console.log('v2.6_Processor: Preparing to send custom HL7 acknowledgment.');
    try {
        const codec = new MLLPCodec();
        codec.sendMessage(responseEvents._socket, hl7MessageString, 'utf-8');
        console.log('v2.6_Processor: Custom HL7 acknowledgment sent.');
    } catch (err) {
        console.error('v2.6_Processor: Failed to send custom ACK, sending AE fallback.', err);
        await responseEvents.sendResponse(ACK_STATUS.APPLICATION_ERROR);
    }
}

setInterval(processNextMessage, CONSTANT.HL7.PROCESS_INTERVAL_MS);

process.on('SIGINT', () => {
    console.log('Worker: Shutting down gracefully...');
});

process.on('uncaughtException', (err) => {
    console.error('uncaughtException:', err);
});
process.on('unhandledRejection', (reason) => {
    console.error('unhandledRejection:', reason);
});
