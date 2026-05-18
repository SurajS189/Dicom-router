/**
 * @file fhir-message-queue.ts
 * @description FHIR MessageQueue using shared Persistent queue implementation.
 * @author Quest-Global
 */

import { CONSTANT, loggerService } from '../../../utilities';
import { PersistentQueue } from '../../../db-manager/utilities';
import { FHIRQueuePayload } from '../../../models-manager/fhir-queue.model';
import { processBundle as processBundleR4 } from '../r4-processor/controller/bundle/bundle.controller';
import { processPatient as processPatientR4 } from '../r4-processor/controller/patient/create.patient.controller';
import { processServiceRequest as processServiceRequestR4 } from '../r4-processor/controller/service-request/create.service-request.controller';
import { processVisit as processVisitR4 } from '../r4-processor/controller/visit/create.visit.controller';

class FHIRMessageQueue extends PersistentQueue<string> {
    constructor() {
        super('FHIR-Message-Queue');
    }

    /**
     * This method is automatically invoked by the underlying `p-queue` executor when
     * a new FHIR message is ready to be processed.
     *
     * @param rawMessage - The raw FHIR message string.
     *
     * @returns A promise that resolves once the FHIR message has been fully processed.
     */
    async handle(rawMessage: string) {
        try {
            const payload: FHIRQueuePayload = JSON.parse(rawMessage);
            if (!payload || !payload.resourceType || !payload.resourceData || !payload.version) {
                loggerService.error('FHIR Queue: handle() failed: Invalid payload structure.');
                return;
            }
            const handlersR4 = {
                [CONSTANT.FHIR.RESOURCE_TYPE.BUNDLE]: processBundleR4,
                [CONSTANT.FHIR.RESOURCE_TYPE.PATIENT]: processPatientR4,
                [CONSTANT.FHIR.RESOURCE_TYPE.ENCOUNTER]: processVisitR4,
                [CONSTANT.FHIR.RESOURCE_TYPE.SERVICE_REQUEST]: processServiceRequestR4,
            };
            if (payload.version === CONSTANT.FHIR.VERSIONS.R4) {
                const handler = handlersR4[payload.resourceType];

                if (handler) {
                    const result = await handler(payload.resourceData as any);
                    loggerService.info(`FHIR Queue: ${payload.resourceType} processed with result: ${JSON.stringify(result)}`);
                } else {
                    loggerService.warn(`FHIR Queue: Unsupported FHIR resource type: ${payload.resourceType}`);
                }
            } else {
                loggerService.warn(`FHIR Queue: Unsupported FHIR version: ${payload.version}`);
            }
        } catch (error: any) {
            loggerService.error(`FHIR Queue: handle() failed: ${error?.message}`);
            throw error;
        }
    }
}

export default new FHIRMessageQueue();
