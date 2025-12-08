/**
 * @file  create.patient.controller.ts
 * @description The controller file for creating a patient.
 * @author Quest-Global
 */

import { Patient } from 'fhir/r4';
import { fhirToModelPatientCreation } from '../../utils/mapper/patient/fhirToModel.patient.util';
import { validatePatientResource } from '../../utils/validator/patient/patient.validator';
import { CONSTANT, loggerService } from '../../../../../utilities';
import { PatientService } from '../../../../../dbManager/services';
import { inspect } from 'util';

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
        const validationResult = validatePatientResource(data);
        if (!validationResult.isValid) {
            loggerService.error(`FHIR Patient validation failed: ${inspect(validationResult.message)}`);
            return { statusCode: STATUS_CODE.BAD_REQUEST, data: validationResult };
        }

        const response = fhirToModelPatientCreation(data);
        const patient = await PatientService.createAndStorePatient(response);

        return { statusCode: STATUS_CODE.SUCCESS, data: patient };
    } catch (error) {
        loggerService.error(`FHIR R4: createPatient error: ${inspect(error)}`);
        throw error;
    }

}
