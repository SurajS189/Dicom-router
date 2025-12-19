/**
 * @file buildMDM_T02.ts
 * @description Build HL7 MDM^T02 message
 * @author Quest-Global
 */

import { Message, randomString } from 'node-hl7-client';
import { inspect } from 'util';
import { DownloadUrlResponse, ReportResponseItem } from '../../../../../../../modelsManager/report-payload.modal';
import { ReportClient } from '../../../../../../../apiManager';
import { convertAttachmentsToBase64 } from '../../../../../../../utilities/base64-convert';
import { loggerService } from '../../../../../../../utilities';
import { HL7MetaData } from '../../../../../../../modelsManager';

export async function buildMDM_T02(payload: ReportResponseItem, meta: HL7MetaData): Promise<Message> {
    const timestamp = new Date()
        .toISOString()
        .replace(/[-:.TZ]/g, '')
        .slice(0, 14);

    /** Collect attachment locations */
    const locations: string[] = [];

    payload.attachments?.forEach((a) => {
        if (a.fileName) locations.push(a.fileName);
        if (a.htmlLocation) locations.push(a.htmlLocation);
    });

    const signedUrlMap: DownloadUrlResponse = await ReportClient.getDownloadUrls(locations);

    const message = new Message({
        messageHeader: {
            msh_9_1: 'MDM',
            msh_9_2: 'T02',
            msh_11_1: 'P',
            msh_10: randomString(16),
        },
    });

    // Application / Facility routing
    message
        .set('MSH.3', meta.sendingApplication)
        .set('MSH.4', meta.sendingFacility)
        .set('MSH.5', meta.receivingApplication ?? '')
        .set('MSH.6', meta.receivingFacility ?? '')
        .set('MSH.12', '2.6');

    // Patient Identification
    const pid = message.addSegment('PID');
    pid.set(3, payload?.patientId ?? '');

    // Observation Request - Context for the Study
    const obr = message.addSegment('OBR');
    obr.set(1, '1');
    obr.set(4, `^${payload?.studyDescription ?? ''}`);
    obr.set(19, payload?.studyNumber ?? '');
    obr.set(24, payload?.modality ?? '');

    // Transcription / Document header
    const txa = message.addSegment('TXA');
    txa.set(1, '1'); // Set ID
    txa.set(2, 'RP'); // Document Type
    txa.set(4, timestamp); // Activity Date/Time
    if (payload?.id) {
        txa.set(12, payload.id);
    }

    /** Convert attachments */
    let obxIndex = 1;

    if (payload.attachments?.length) {
        for (const a of payload.attachments) {
            if (a.fileName) {
                const pdfMatch = signedUrlMap.find((x) => x.location === a.fileName);

                if (pdfMatch?.downloadUrl) {
                    try {
                        const attachment = await convertAttachmentsToBase64(a.fileName, pdfMatch.downloadUrl);

                        if (attachment?.base64data) {
                            addObxED(message, {
                                index: obxIndex++,
                                idCode: 'REPORT',
                                idText: 'PDF',
                                mimeType: 'application/pdf',
                                dataSubtype: 'PDF',
                                base64data: attachment.base64data,
                            });
                        } else {
                            loggerService.warn(`PDF conversion returned empty for ${a.fileName}`);
                        }
                    } catch (error) {
                        loggerService.error(`Failed PDF conversion ${a.fileName}: ${inspect(error)}`);
                    }
                }
            }

            if (a.htmlLocation) {
                const htmlMatch = signedUrlMap.find((x) => x.location === a.htmlLocation);

                if (htmlMatch?.downloadUrl) {
                    try {
                        const attachment = await convertAttachmentsToBase64(a.htmlLocation, htmlMatch.downloadUrl);

                        if (attachment?.base64data) {
                            addObxED(message, {
                                index: obxIndex++,
                                idCode: 'REPORT',
                                idText: 'HTML',
                                mimeType: 'text/html',
                                dataSubtype: 'HTML',
                                base64data: attachment.base64data,
                            });
                        } else {
                            loggerService.warn(`HTML conversion returned empty for ${a.htmlLocation}`);
                        }
                    } catch (error) {
                        loggerService.error(`Failed HTML conversion ${a.htmlLocation}: ${inspect(error)}`);
                    }
                }
            }
        }
    }

    return message;
}

function addObxED(
    message: Message,
    params: {
        index: number;
        idCode: string; // e.g. REPORT
        idText: string; // PDF | HTML
        mimeType: string; // application/pdf | text/html
        dataSubtype: string; // PDF | HTML
        base64data: string;
        timestamp?: string;
    },
): void {
    const obx = message.addSegment('OBX');

    // Use numeric indices for the OBX segment
    obx.set(1, params.index); // OBX-1: Set ID
    obx.set(2, 'ED'); // OBX-2: Value Type
    obx.set(3, `${params.idCode}^${params.idText}`); // OBX-3: Observation Identifier

    // OBX-5 is the ED (Encapsulated Data) type
    // Path 5.2 = Type of Data, 5.3 = Data Subtype, 5.4 = Encoding, 5.5 = Data
    obx.set('5.2', params.mimeType);
    obx.set('5.3', params.dataSubtype);
    obx.set('5.4', 'Base64');
    obx.set('5.5', params.base64data);

    obx.set(11, 'F'); // OBX-11: Result Status (Final)

    if (params.timestamp) {
        obx.set(14, params.timestamp);
    }
}
