/**
 * @file base_processor.ts
 * @description HL7 message base processor
 * @author Quest-Global 
 */

import { Message } from "node-hl7-client";
import { CONSTANT } from '../../../utilities';
import { MessageQueueItem } from '../../types/message-queue.model';

const HEADER = CONSTANT.HL7.MESSAGE_HEADER;

export default class BaseHL7Processor {

    /**
     * Performs basic validation on the HL7 message header (MSH segment).
     * @param parsedMessage - The parsed HL7 message object from node-hl7-server.
     * @returns True if message passes basic validation, false otherwise.
     */
    validateMessage(parsedMessage: Message | null | undefined): boolean {
        if (!parsedMessage) {
            console.error('Processor: Message is null or undefined for validation.');
            return false;
        }

        const mshSegment = parsedMessage.get(HEADER.HEADER);

        if (!mshSegment) {
            console.error('Processor: MSH segment not found or is empty.');
            return false;
        }

        const messageType = parsedMessage.get(HEADER.MESSAGE_TYPE);
        const triggerEvent = parsedMessage.get(HEADER.TRIGGER_EVENT);
        const messageControlId = parsedMessage.get(HEADER.CONTROL_ID);
        const hl7Version = parsedMessage.get(HEADER.VERSION);

        if (!messageType || !triggerEvent || !messageControlId || !hl7Version) {
            console.error(`Processor: Missing required MSH fields for validation. ${HEADER.MESSAGE_TYPE}: ${messageType}, ${HEADER.TRIGGER_EVENT}: ${triggerEvent}, ${HEADER.CONTROL_ID}: ${messageControlId}, ${HEADER.VERSION}: ${hl7Version}`);
            return false;
        }

        console.log(`Processor: MSH Validation successful for ${messageType}^${triggerEvent}.`);
        return true;
    }

    /**
     * Processes an HL7 message based on its type and returns a response HL7 string.
     * @param parsedMessage - The parsed HL7 message object from node-hl7-server.
     * @returns The HL7 response message string (e.g., RSP^K22) or null if no specific response is needed.
     */
    async processMessage(messageQueueItem: MessageQueueItem): Promise<string | null> {
        const parsedMessage: Message = messageQueueItem.message as Message;
        const messageType = parsedMessage.get(HEADER.MESSAGE_TYPE);
        const triggerEvent = parsedMessage.get(HEADER.TRIGGER_EVENT);

        console.log(`Processor: Attempting to process message type: ${messageType}^${triggerEvent}`);

        if (`${messageType}` === CONSTANT.HL7.V2_6.QUERY.MESSAGE_TYPE && `${triggerEvent}` === CONSTANT.HL7.V2_6.QUERY.EVENT) {
            console.log('Processor: Handling QBP^Q22 - Patient Query message.');
            const patientId = parsedMessage.get(CONSTANT.HL7.V2_6.QUERY.PATIENT_ID);
            console.log(`Processor: Query for Patient ID: ${patientId}`);
            // return null to return default acknowledgment
            return null;
        } else {
            console.log(`Processor: Message type ${messageType}^${triggerEvent} not specifically handled for response generation.`);
            return null;
        }
    }
}
