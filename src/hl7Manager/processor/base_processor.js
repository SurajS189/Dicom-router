/**
 * @file hl7Manager/queue/message_queue.ts
 * @description HL7 message queue
 * @author Quest-Global 
 */

import { getHl7Timestamp, generateMessageId } from '../utils/index.js';
import { getPatientById } from '../data/patient_repository.js';
import { createPatient } from './patient/create.js';

export default class BaseHL7Processor {
    constructor() {
    }

    /**
     * Performs basic validation on the HL7 message header (MSH segment).
     * @param {object} parsedMessage - The parsed HL7 message object from node-hl7-server.
     * @returns {boolean} True if message passes basic validation, false otherwise.
     */
    validateMessage(parsedMessage) {
        if (!parsedMessage) {
            console.error('Processor: Message is null or undefined for validation.');
            return false;
        }

        const mshSegment = parsedMessage.get('MSH');

        if (!mshSegment) {
            console.error('Processor: MSH segment not found or is empty.');
            return false;
        }

        const messageType = parsedMessage.get('MSH.9.1');
        const triggerEvent = parsedMessage.get('MSH.9.2');
        const messageControlId = parsedMessage.get('MSH.10');
        const hl7Version = parsedMessage.get('MSH.12');

        if (!messageType || !triggerEvent || !messageControlId || !hl7Version) {
            console.error(`Processor: Missing required MSH fields for validation. MSH.9.1: ${messageType}, MSH.9.2: ${triggerEvent}, MSH.10: ${messageControlId}, MSH.12: ${hl7Version}`);
            return false;
        }

        console.log(`Processor: MSH Validation successful for ${messageType}^${triggerEvent}.`);
        return true;
    }

    /**
     * Processes an HL7 message based on its type and returns a response HL7 string.
     * @param {object} parsedMessage - The parsed HL7 message object from node-hl7-server.
     * @returns {string | null} The HL7 response message string (e.g., RSP^K22) or null if no specific response is needed.
     */
    processMessage(parsedMessage) {
        const messageType = parsedMessage.get('MSH.9.1');
        const triggerEvent = parsedMessage.get('MSH.9.2');
        const originalMessageControlId = parsedMessage.get('MSH.10');

        console.log(`Processor: Attempting to process message type: ${messageType}^${triggerEvent}`);

        if (`${messageType}` === 'QBP' && `${triggerEvent}` === 'Q22') {
            console.log('Processor: Handling QBP^Q22 - Patient Query message.');
            const patientId = parsedMessage.get('QPD.3.1'); // Assuming patient ID is in QPD.3.1 for QBP^Q22
            console.log(`Processor: Query for Patient ID: ${patientId}`);

            const patientData = getPatientById(patientId);
            console.log(`Processor: Query for Patient ID: ${patientData}`);
            return this.createRSPK22Response(parsedMessage, patientData);
        }
        if (`${messageType}` === 'ADT' && `${triggerEvent}` === 'A04'){
            const patientData = createPatient(parsedMessage);
            console.log(patientData);
            return this.createRSPK22Response(parsedMessage, patientData);
        } else {
            console.log(`Processor: Message type ${messageType}^${triggerEvent} not specifically handled for response generation.`);
            return null;
        }
    }

    /**
     * Creates an RSP^K22 response message for a QBP^Q22 query.
     * @param {object} originalMessage - The original parsed QBP message.
     * @param {object|null} patientData - The patient data object, or null if not found.
     * @returns {string} The RSP^K22 HL7 message string.
     */
    createRSPK22Response(originalMessage, patientData) {
        const currentTimestamp = getHl7Timestamp();
        const newMessageId = generateMessageId();
        const originalMessageControlId = originalMessage.get('MSH.10');

        // Extract relevant MSH fields from original message to build response MSH
        const originalSendingApp = originalMessage.get('MSH.3');
        const originalSendingFac = originalMessage.get('MSH.4');
        const originalReceivingApp = originalMessage.get('MSH.5');
        const originalReceivingFac = originalMessage.get('MSH.6');
        const originalVersion = originalMessage.get('MSH.12');

        // MSH Segment: Swap sender/receiver for the response
        const msh = `MSH|^~\\&|${originalReceivingApp}|${originalReceivingFac}|` +
                    `${originalSendingApp}|${originalSendingFac}|${currentTimestamp}||RSP^K22|${newMessageId}|P|${originalVersion}`;

        // MSA Segment: Acknowledgment of the QBP message
        let msaStatus = patientData ? 'AA' : 'AE'; // AA if patient found, AE if not
        let msaText = patientData ? 'Query successful, patient found.' : 'Patient not found for query.';
        const msa = `MSA|${msaStatus}|${originalMessageControlId}|${msaText}`;

        let responseSegments = [msh, msa];

        // QAK Segment: Query Acknowledgment
        const queryTag = originalMessage.get('QPD.2');
        const queryResponseStatus = patientData ? 'OK' : 'NF'; // OK for found, NF for not found
        const qak = `QAK|${queryTag}|${queryResponseStatus}`;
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
