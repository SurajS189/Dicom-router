/**
 * @file createRSP_K11.ts
 * @description Create HL7 response message from received data.
 * @author Quest-Global 
 */

import { Message } from "node-hl7-client";
import { getHl7Element, getHl7Timestamp } from "../../../../../utils";
import { CONSTANT, loggerService } from "../../../../../../../utilities";
import { createOBXSegmentWithPDF } from "../../../../../utils/generateObxPdf";
import { fileURLToPath } from "url";
const __filename = fileURLToPath(import.meta.url);
const logger = loggerService.createLogger(__filename);

const HEADER = CONSTANT.HL7.MESSAGE_HEADER;
const QUERY = CONSTANT.HL7.V2_6.QUERY_REPORT;

/**
 * Create HL7 response message from received data..
 *
 * @param {Message} original - HL7 message
 * @returns - Returns HL7 response message.
 */
export function createRSPK11Response(original: Message): string {
    const messageControlId = getHl7Element(original, HEADER.CONTROL_ID).toString();
    const queryTag = getHl7Element(original, QUERY.QUERY_TAG).toString();
    const recievingApp = getHl7Element(original, HEADER.RECIEVING_APP).toString();
    const recievingFac = getHl7Element(original, HEADER.RECIEVING_FACILITY).toString();
    const sendingApp = getHl7Element(original, HEADER.SENDING_APP).toString();
    const sendingFac = getHl7Element(original, HEADER.SENDING_FACILITY).toString();
    const qrdSegment = getHl7Element(original, QUERY.QUERY).toString()
    const queryName = getHl7Element(original, QUERY.QUERY_NAME).toString()
    const msh = `${HEADER.HEADER}|^~\\&|${sendingApp}|${sendingFac}|${recievingApp}|${recievingFac}|${getHl7Timestamp()}||RSP^K11|${messageControlId}|P|2.6`;

    const response = new Message({ text: msh });

    let msa = response.addSegment('MSA');
    msa.set(1, CONSTANT.HL7.ACK_STATUS.APPLICATION_ACCEPT);
    msa.set(2, messageControlId);

    const qak = response.addSegment('QAK');
    qak.set(1, queryTag);
    qak.set(2, 'OK');

    response.addSegment(qrdSegment);

    logger.info(`Recieved query for generating response: ${queryName}`);
    if (queryName === "SCAN_REPORT_QUERY") {
        logger.info("Generating response message for scan report query via RSP^K11 for patient:");
        const obx = createOBXSegmentWithPDF('../../../../test/reports/sample_report.pdf');
        response.addSegment(obx);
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
function generateHl7ErrorMessage(msh: string, messageControlId: string, queryTag: string, qrdSegment: string): string {
    const errorResponse = new Message({ text: msh });

    let msaError = errorResponse.addSegment('MSA');
    msaError.set(1, CONSTANT.HL7.ACK_STATUS.APPLICATION_ERROR);
    msaError.set(2, messageControlId);

    const qakError = errorResponse.addSegment('QAK');
    qakError.set(1, queryTag);
    qakError.set(2, 'AE');

    errorResponse.addSegment(qrdSegment);

    return errorResponse.toString();
}