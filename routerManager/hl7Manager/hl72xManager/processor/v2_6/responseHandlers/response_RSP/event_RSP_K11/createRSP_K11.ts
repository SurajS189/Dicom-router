/**
 * @file createRSP_K11.ts
 * @description Create HL7 response message from received data.
 * @author Quest-Global
 */

import { Message } from 'node-hl7-client';
import { getHl7Element, getHl7Timestamp } from '../../../../../utils';
import { CONSTANT } from '../../../../../../../utilities';

const HEADER = CONSTANT.HL7.MESSAGE_HEADER;
const QUERY = CONSTANT.HL7.V2_6.QUERY_REPORT;

/**
 * Create HL7 response message from received data..
 *
 * @param {Message} original - HL7 message
 * @returns - Returns HL7 response message.
 */
export function createRSPK11Response(original: Message): string {
    const messageControlId = getHl7Element(original, HEADER.CONTROL_ID)?.toString();
    const queryTag = getHl7Element(original, QUERY.QUERY_TAG)?.toString();
    const recievingApp = getHl7Element(original, HEADER.RECIEVING_APP)?.toString();
    const recievingFac = getHl7Element(original, HEADER.RECIEVING_FACILITY)?.toString();
    const sendingApp = getHl7Element(original, HEADER.SENDING_APP)?.toString();
    const sendingFac = getHl7Element(original, HEADER.SENDING_FACILITY)?.toString();
    const qrdSegment = getHl7Element(original, QUERY.QUERY)?.toString();
    const queryName = getHl7Element(original, QUERY.QUERY_NAME)?.toString();
    const msh = `${HEADER.HEADER}|^~\\&|${sendingApp}|${sendingFac}|${recievingApp}|${recievingFac}|${getHl7Timestamp()}||RSP^K11|${messageControlId}|P|2.6`;

    const response = new Message({ text: msh });

    const msa = response.addSegment(CONSTANT.HL7.MESSAGE_SEGMENT);
    msa.set(1, CONSTANT.HL7.ACK_STATUS.APPLICATION_ACCEPT);
    msa.set(2, messageControlId);

    const qak = response.addSegment(CONSTANT.HL7.MESSAGE_ACK);
    qak.set(1, queryTag);
    qak.set(2, CONSTANT.EXAM_STATUS.OK);

    if (qrdSegment) response.addSegment(qrdSegment);

    if (queryName === QUERY.REPORT) {

        // TODO: Add segment for PDF file path with dynamic S3 integration: response.addSegment(obx);
        return response.toString();
    }

    return generateHl7ErrorMessage(msh, messageControlId, queryTag, qrdSegment);
}

/**
 * Create error response.
 *
 * @param {string} msh - HL7 message header
 * @param {string} messageControlId - Message control id
 * @param {string} qrdSegment - Query message
 * @returns - Returns error response.
 */
function generateHl7ErrorMessage(msh: string, messageControlId?: string, queryTag?: string, qrdSegment?: string): string {
    const errorResponse = new Message({ text: msh });

    const msaError = errorResponse.addSegment(CONSTANT.HL7.MESSAGE_SEGMENT);
    msaError.set(1, CONSTANT.HL7.ACK_STATUS.APPLICATION_ERROR);
    msaError.set(2, messageControlId);

    const qakError = errorResponse.addSegment(CONSTANT.HL7.MESSAGE_ACK);
    qakError.set(1, queryTag);
    qakError.set(2, CONSTANT.HL7.ACK_STATUS.APPLICATION_ERROR);

    if (qrdSegment) errorResponse.addSegment(qrdSegment);

    return errorResponse.toString();
}
