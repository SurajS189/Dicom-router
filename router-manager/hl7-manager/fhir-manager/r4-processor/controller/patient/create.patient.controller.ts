/**
 * @file  create.patient.controller.ts
 * @description The controller file for creating a patient.
 * @author Quest-Global
 */

import { Patient } from 'fhir/r4';
import { fhirToModelPatientCreation } from '../../utils/mapper/patient/fhir-to-model.patient.util';
import { CONSTANT, loggerService } from '../../../../../utilities';
import { PatientService } from '../../../../../db-manager/services';
import { inspect } from 'util';
import { FHIRQueuePayload } from '../../../../../models-manager/fhir-queue.model';
import FHIRMessageQueue from '../../../worker/fhir-message-queue';
import { createFhirResourceValidator } from '../../utils/validator/fhir-resource-validator.factory';

const { STATUS_CODE } = CONSTANT;

/**
 * Receives patient data and add data to patient list database.
 *
 * @params data - Patient details.
 * @return returns response whether patient is created or not.
 */
export async function createPatient(data: Patient) {
    try {
        loggerService.info('FHIR R4: createPatient called.');
        const payload: FHIRQueuePayload = {
            resourceType: CONSTANT.FHIR.RESOURCE_TYPE.PATIENT,
            resourceData: data,
            timestamp: new Date().toISOString(),
            version: CONSTANT.FHIR.VERSIONS.R4,
        };

        await FHIRMessageQueue.enqueue(JSON.stringify(payload));
        return { statusCode: STATUS_CODE.ACCEPT, data: null };
    } catch (error) {
        loggerService.error(`FHIR R4: createPatient error: ${inspect(error)}`);
        throw error;
    }
}

export async function processPatient(data: Patient) {
    try {
        const validatePatientResource = createFhirResourceValidator({
            resourceType: CONSTANT.FHIR.RESOURCE_TYPE.PATIENT,
            label: CONSTANT.FHIR.RESOURCE_TYPE.PATIENT,
        });
        const validationResult = validatePatientResource(data);
        if (!validationResult.isValid) {
            loggerService.error(`FHIR Patient R4 validation failed: ${inspect(validationResult.message)}`);
            return { result: validationResult , data: null };
        }
        const response = fhirToModelPatientCreation(data);
        const patient = await PatientService.createAndStorePatient(response);
        return patient;
    } catch (error) {
        loggerService.error(`FHIR R4: processPatient error: ${inspect(error)}`);
        throw error;
    }
}
