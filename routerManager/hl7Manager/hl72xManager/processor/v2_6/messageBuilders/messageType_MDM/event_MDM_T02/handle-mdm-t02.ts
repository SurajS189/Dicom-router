/**
 * @file handle-mdm-t02.ts
 * @description Build HL7 message object for MDM_T02 event.
 * @author Quest-Global
 */

import { ReportResponseItem } from '../../../../../../../models-manager/report-payload.modal';
import { loggerService } from '../../../../../../../utilities';
import { buildMDM_T02 } from './build-mdm-t02';
import { inspect } from 'util';
import { Message } from 'node-hl7-client';
import { HL7MetaData } from '../../../../../../../models-manager';


export async function handleMDM_T02(
    payload: ReportResponseItem,
    meta: HL7MetaData,
): Promise<Message | null> {
    try {
        loggerService.info('HL7: handleMDM_T02 called.');

        if (!payload) {
            loggerService.error('HL7: Empty report payload received.');
            return null;
        }

        if (!meta?.sendingApplication || !meta?.sendingFacility) {
            loggerService.error('HL7: Missing sending application or facility.');
            return null;
        }

        const hl7Message = await buildMDM_T02(payload, meta);

        loggerService.info(`HL7: MDM_T02 message built successfully.`);

        return hl7Message;
    } catch (error) {
        loggerService.error(
            `HL7: handleMDM_T02 error: ${inspect(error)}`,
        );
        return null;
    }
}


