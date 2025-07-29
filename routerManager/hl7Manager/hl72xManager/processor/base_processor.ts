/**
 * @file message_queue.ts
 * @description HL7 message queue
 * @author Quest-Global 
 */

import { getHl7Timestamp, generateMessageId } from '../utils/index';
import { Message } from "node-hl7-client";
import { CONSTANT } from '../../../utilities';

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
    async processMessage(parsedMessage: Message): Promise<string | null> {
        const messageType = parsedMessage.get(HEADER.MESSAGE_TYPE);
        const triggerEvent = parsedMessage.get(HEADER.TRIGGER_EVENT);

        console.log(`Processor: Attempting to process message type: ${messageType}^${triggerEvent}`);

        if (`${messageType}` === CONSTANT.HL7.V2_6.QUERY.MESSAGE_TYPE && `${triggerEvent}` === CONSTANT.HL7.V2_6.QUERY.EVENT) {
            console.log('Processor: Handling QBP^Q22 - Patient Query message.');
            const patientId = parsedMessage.get(CONSTANT.HL7.V2_6.QUERY.PATIENT_ID);
            console.log(`Processor: Query for Patient ID: ${patientId}`);

            // TODO: Get data and return created response
            return null;
        } else {
            console.log(`Processor: Message type ${messageType}^${triggerEvent} not specifically handled for response generation.`);
            return null;
        }
    }

    /**
     * Creates an RSP^K22 response message for a QBP^Q22 query.
     * @param originalMessage - The original parsed QBP message.
     * @param patientData - The patient data object if not found.
     * @returns The RSP^K22 HL7 message string.
     */
    createRSPK22Response(originalMessage: Message, patientData: any): string {
        const currentTimestamp = getHl7Timestamp();
        const newMessageId = generateMessageId();
        const originalMessageControlId = originalMessage.get(HEADER.CONTROL_ID) || '';

        // Extract relevant MSH fields from original message to build response MSH
        const originalSendingApp = originalMessage.get(HEADER.SENDING_APP) || '';
        const originalSendingFac = originalMessage.get(HEADER.SENDING_FACILITY) || '';
        const originalReceivingApp = originalMessage.get(HEADER.RECIEVING_APP) || '';
        const originalReceivingFac = originalMessage.get(HEADER.RECIEVING_FACILITY) || '';
        const originalVersion = originalMessage.get(HEADER.VERSION) || '';

        // MSH Segment: Swap sender/receiver for the response
        const msh = `MSH|^~\\&|${originalReceivingApp}|${originalReceivingFac}|` +
            `${originalSendingApp}|${originalSendingFac}|${currentTimestamp}||RSP^K22|${newMessageId}|P|${originalVersion}`;

        // MSA Segment: Acknowledgment of the QBP message
        const msaStatus = patientData ? CONSTANT.HL7.ACK_STATUS.APPLICATION_ACCEPT : CONSTANT.HL7.ACK_STATUS.APPLICATION_ERROR;
        const msaText = patientData ? 'Query successful, patient found.' : 'Patient not found for query.';
        const msa = `MSA|${msaStatus}|${originalMessageControlId}|${msaText}`;

        const responseSegments = [msh, msa];

        // QAK Segment: Query Acknowledgment
        const queryTag = originalMessage.get(CONSTANT.HL7.V2_6.QUERY.ACK) || '';
        const qak = `QAK|${queryTag}`;
        responseSegments.push(qak);

        // PID Segment: Patient Identification (only if patient data is found)
        if (patientData) {
            // PID|1||<Patient ID>||<Last Name>^<First Name>||<DOB>|<Gender>|||<Address>||<Phone>|||||
            const pid = `PID|1||${patientData.id}||${patientData.lastName}^${patientData.firstName}||${patientData.dob}|${patientData.gender}|||${patientData.address}||${patientData.phone}|||||`;
            responseSegments.push(pid);
        }

        return responseSegments.join('\r');
    }
}
