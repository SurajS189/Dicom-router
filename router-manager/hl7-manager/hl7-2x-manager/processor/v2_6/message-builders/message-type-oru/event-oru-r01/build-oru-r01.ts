/**
 * @file build-oru-r01.ts
 * @description Build HL7 ORU^R01 message
 */

import { Message, randomString } from 'node-hl7-client';
import { inspect } from 'util';
import { ReportResponseItem } from '../../../../../../../models-manager/report-payload.modal';
import { ReportClient } from '../../../../../../../api-manager';
import { CONSTANT, loggerService } from '../../../../../../../utilities';
import { HL7MetaData } from '../../../../../../../models-manager';

export async function buildORU_R01(payload: ReportResponseItem, meta: HL7MetaData): Promise<Message> {
    const timestamp = formatHL7Timestamp();

    const message = new Message({
        messageHeader: {
            msh_9_1: 'ORU',
            msh_9_2: 'R01',
            msh_11_1: 'P',
            msh_10: randomString(16),
        },
    });

    /** Application routing */
    message
        .set('MSH.3', meta.sendingApplication ?? CONSTANT.HL7.V2_6.REPORT_BUILD.UNKNOWN_APPLICATION)
        .set('MSH.4', meta.sendingFacility ?? CONSTANT.HL7.V2_6.REPORT_BUILD.UNKNOWN_FACILITY)
        .set('MSH.5', meta.receivingApplication ?? CONSTANT.HL7.V2_6.REPORT_BUILD.UNKNOWN_APPLICATION)
        .set('MSH.6', meta.receivingFacility ?? CONSTANT.HL7.V2_6.REPORT_BUILD.UNKNOWN_FACILITY)
        .set('MSH.7', timestamp)
        .set('MSH.12', '2.6');

    /** Patient Identification */
    const pid = message.addSegment('PID');
    pid.set(3, payload?.patientId ?? '');

    /** Observation Request (Study Context) */
    const obr = message.addSegment('OBR');
    obr.set(1, '1');
    obr.set(4, `^${payload?.studyDescription ?? ''}`);
    obr.set(18, payload?.studyNumber ?? '');
    obr.set(24, payload?.modality ?? '');
    obr.set(7, timestamp); // observation date/time

    /** Convert attachments into OBX observations */

    let obxIndex = 1;

    if (!payload?.reports?.length) {
        loggerService.warn('Build ORU_R01: No reports found in payload.');
        return message;
    }

    const reportUrlResults = await Promise.all(
        payload.reports.map(async(report) => {
            const version = report.versions?.[0];

            if (!version?.id) {
                loggerService.warn(`ORU_R01: Report ${report.id} has no valid version.`);
                return null;
            }

            try {
                const downloadUrls = await ReportClient.getDownloadUrlsByVersion(version.id);
                return { versionId: version.id, downloadUrls };
            } catch (error) {
                loggerService.error(`ORU_R01: Failed to fetch URLs for report ${report.id}, reportVersion ${version.id}: ${inspect(error)}`);
                return null;
            }
        })
    );

    for (const result of reportUrlResults) {
        if (!result) {
            continue;
        }

        const { versionId, downloadUrls } = result;

        /** Short PDF URL */
        if (downloadUrls.shortPdfUrl) {
            try {
                addObxUrl(message, {
                    index: obxIndex++,
                    idCode: CONSTANT.HL7.V2_6.REPORT_BUILD.OBX_SEGMENT.ID_CODE_REPORT,
                    idText: CONSTANT.HL7.V2_6.REPORT_BUILD.OBX_SEGMENT.ID_TEXT_PDF,
                    url: downloadUrls.shortPdfUrl,
                    timestamp,
                });
            } catch (error) {
                loggerService.error(`ORU_R01: Failed adding URL for reportVersion ${versionId}: ${inspect(error)}`);
            }
        } else {
            loggerService.warn(`ORU_R01: No shortPdfUrl for reportVersion ${versionId}`);
        }
    }

    return message;
}

function addObxUrl(
    message: Message,
    params: {
        index: number;
        idCode: string;
        idText: string;
        url: string;
        timestamp?: string;
    },
): void {
    const obx = message.addSegment('OBX');

    obx.set(1, params.index); // OBX-1 Set ID
    obx.set(2, 'RP'); // OBX-2 Value Type (Reference Pointer)
    obx.set(3, `${params.idCode}^${params.idText}`); // OBX-3 Observation Identifier
    obx.set(5, params.url); // OBX-5 Observation Value (URL)

    obx.set(11, 'F'); // Final
    obx.set(14, params.timestamp); // Observation time
}

function formatHL7Timestamp(date = new Date()): string {
    return date.toISOString().slice(0, 19).replace(/[-:T]/g, '');
}
