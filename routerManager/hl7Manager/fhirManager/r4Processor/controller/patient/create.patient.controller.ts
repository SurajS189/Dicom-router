/**
 * @file  create.patient.controller.ts
 * @description The controller file for creating a patient.
 * @author Quest-Global  
 */

import { Patient } from "fhir/r4";
import { fhirToModelPatientCreation } from "../../utils/mapper/patient/fhirToModel.patient.util";
import { PatientService } from '../../../../../databaseManager/services/index';
import { validatePatientResource } from "../../utils/validator/patient/patient.validator";
import { CONSTANT } from "../../../../../utilities";

const STATUS_CODE = CONSTANT.STATUS_CODE;
import { loggerService } from "../../../../../utilities";
import { fileURLToPath } from "url";
const __filename = fileURLToPath(import.meta.url);
const logger = loggerService.createLogger(__filename);

/**
 * Receives patient data and add data to patient list database.
 * 
 * @params data - Patient details.
 * @return returns response whether patient is created or not.
 */
export async function createPatient(data: Patient) {
    logger.info(`Fhir received data: \n`, JSON.stringify(data));

    const validationResult = validatePatientResource(data);
    if (!validationResult.isValid) {
        logger.error('FHIR Patient validation failed:', validationResult.message);
        return { statusCode: STATUS_CODE.BAD_REQUEST, data: validationResult };
    }

    const response = fhirToModelPatientCreation(data);
    const patient = await PatientService.create(response, '*');
    logger.info(`\n Fhir parsed data: \n`, patient);
    return { statusCode: STATUS_CODE.SUCCESS, data: response };
}