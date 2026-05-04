/**
 * @file handle-oru-r01.ts
 * @description Build HL7 message object for ORU_R01 event.
 * @author Quest-Global
 */

import { ReportResponseItem } from '../../../../../../../models-manager/report-payload.modal';
import { loggerService } from '../../../../../../../utilities';
import { inspect } from 'util';
import { Message } from 'node-hl7-client';
import { HL7MetaData } from '../../../../../../../models-manager';
import { buildORU_R01 } from './build-oru-r01';


export async function handleORU_R01(
    payload: ReportResponseItem,
    meta: HL7MetaData,
): Promise<Message | null> {
    try {
        loggerService.info('HL7: handleORU_R01 called.');

        if (!payload) {
            loggerService.error('HL7: Empty report payload received.');
            return null;
        }

        if (!meta?.sendingApplication || !meta?.sendingFacility) {
            loggerService.error('HL7: Missing sending application or facility.');
            return null;
        }

        const hl7Message = await buildORU_R01(payload, meta);

        loggerService.info(`HL7: ORU_R01 message built successfully for id: ${payload.id} for patientId: ${payload.patientId}`);

        return hl7Message;
    } catch (error) {
        loggerService.error(
            `HL7: handleORU_R01 error: ${inspect(error)}`,
        );
        return null;
    }
}


