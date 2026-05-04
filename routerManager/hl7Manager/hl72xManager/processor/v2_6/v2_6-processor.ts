/**
 * @file v2_6-processor.ts
 * @description HL7 message processor for v2.6
 * @author Quest
 */

import { Message } from 'node-hl7-client';
import BaseHL7Processor from '../base-processor';
import { handleADT_A04 } from './message-handlers/message-type-adt/event-adt-a04/handle-adt-a04';
import { CONSTANT, loggerService } from '../../../../utilities';
import { createRSPK11Response } from './response-handlers/response-rsp/event-rsp-k11/create-rsp-k11';
import { handleQBP_Q11 } from './message-handlers/message-type-qbp/event-qbp-q11/handle-qbp-q11';
import { handleQRY_R02 } from './message-handlers/message-type-qry/event-qry-r02/handle-qry-r02';
import { createORFR04Response } from './response-handlers/response-orf/event-orf-r04/create-orf-r04';
import { handleADT_A01 } from './message-handlers/message-type-adt/event-adt-a01/handle-adt-a01';
import { handleORM_O01 } from './message-handlers/message-type-orm/event-orm-o01/handle-orm-o01';
import { inspect } from 'util';
import { handleADT_A11 } from './message-handlers/message-type-adt/event-adt-a11/handle-adt-a11';

const HEADER = CONSTANT.HL7.MESSAGE_HEADER;
const { V2_6 } = CONSTANT.HL7;

export class V2_6_Processor extends BaseHL7Processor {
    /**
     * Performs basic validation on the HL7 message header (MSH segment).
     * @param parsedMessage - The parsed HL7 message object from node-hl7-server.
     * @returns True if message passes basic validation, false otherwise.
     */
    validateMessage(parsedMessage: Message | null | undefined): boolean {
        if (!parsedMessage) {
            loggerService.error('v2.6_Processor: Message is null or undefined for validation.');
            return false;
        }

        const mshSegment = parsedMessage.get(HEADER.HEADER);

        if (!mshSegment) {
            loggerService.error('v2.6_Processor: MSH segment not found or is empty.');
            return false;
        }

        const messageType = parsedMessage.get(HEADER.MESSAGE_TYPE);
        const triggerEvent = parsedMessage.get(HEADER.TRIGGER_EVENT);
        const messageControlId = parsedMessage.get(HEADER.CONTROL_ID);
        const hl7Version = parsedMessage.get(HEADER.VERSION);

        if (!messageType || !triggerEvent || !messageControlId || !hl7Version) {
            loggerService.error(
                `v2.6_Processor: Missing required MSH fields for validation. ${HEADER.MESSAGE_TYPE}: ${messageType}, ${HEADER.TRIGGER_EVENT}: ${triggerEvent}, ${HEADER.CONTROL_ID}: ${messageControlId}, ${HEADER.VERSION}: ${hl7Version}`,
            );
            return false;
        }

        loggerService.info(`v2.6_Processor: MSH Validation successful for ${messageType}^${triggerEvent}.`);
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
        const key = `${messageType}^${triggerEvent}`;

        loggerService.info(`v2.6_Processor: Attempting to process message type: ${messageType}^${triggerEvent}`);
        switch (key) {
            case `${V2_6.REGISTER_PATIENT.MESSAGE_TYPE}^${V2_6.REGISTER_PATIENT.TRIGGER_EVENT}`: {
                const patientDataADT = await handleADT_A04(parsedMessage);
                loggerService.info(`v2.6_Processor: Received HL7 ADT^A04 message, parsed patient: ${inspect(patientDataADT, { depth: 10 })}`);
                return null;
            }

            case `${V2_6.QUERY_REPORT.MESSAGE_TYPE}^${V2_6.QUERY_REPORT.TRIGGER_EVENT}`: {
                const patientDataQBP = await handleQBP_Q11(parsedMessage);
                loggerService.info(`v2.6_Processor: Received HL7 QBP^Q11 message, parsed patient: ${inspect(patientDataQBP, { depth: 10 })}`);
                return createRSPK11Response(parsedMessage);
            }

            case `${V2_6.QUERY_REPORT_LEGACY.MESSAGE_TYPE}^${V2_6.QUERY_REPORT_LEGACY.TRIGGER_EVENT}`: {
                const patientDataQRY = await handleQRY_R02(parsedMessage);
                loggerService.info(`v2.6_Processor: Received HL7 QRY^R02 message, parsed patient: ${inspect(patientDataQRY, { depth: 5 })}`);
                return createORFR04Response(parsedMessage);
            }

            case `${V2_6.ADMIT_VISIT.MESSAGE_TYPE}^${V2_6.ADMIT_VISIT.TRIGGER_EVENT}`: {
                const visitDataADT = await handleADT_A01(parsedMessage);
                loggerService.info(`v2.6_Processor: Received HL7 ADT^A01 message, parsed visit: ${inspect(visitDataADT, { depth: 5 })}`);
                return null;
            }

            case `${V2_6.ORDER_CREATE.MESSAGE_TYPE}^${V2_6.ORDER_CREATE.TRIGGER_EVENT}`: {
                const orderData = await handleORM_O01(parsedMessage);
                loggerService.info(`v2.6_Processor: Received HL7 ORM^O01 message, parsed order: ${inspect(orderData, { depth: 5 })}`);
                return null;
            }

            case `${V2_6.CANCEL_VISIT.MESSAGE_TYPE}^${V2_6.CANCEL_VISIT.TRIGGER_EVENT}`: {
                const visitDataADT = await handleADT_A11(parsedMessage);
                loggerService.info(`v2.6_Processor: Received HL7 ADT^A11 message, parsed visit: ${inspect(visitDataADT, { depth: 5 })}`);
                return null;
            }

            default:
                loggerService.info(`v2.6_Processor: Message type ${messageType}^${triggerEvent} not specifically handled for response generation.`);
                return CONSTANT.HL7.ACK_STATUS.APPLICATION_REJECT;
        }
    }
}
