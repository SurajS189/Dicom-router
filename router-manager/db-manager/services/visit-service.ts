/**
 * @file [visit-service.ts]
 * @description Handles business logic for visit creation
 */

import { inspect } from 'util';
import { PatientClient } from '../../api-manager';
import { PatientModel, PatientVisitModel } from '../../models-manager';
import { formatGenderForAPI, loggerService } from '../../utilities';
import { PatientRepository, VisitRepository, WorklistRepository } from '../repository';
import { CancelVisitModel } from '../../models-manager/patient-visit.model';

class VisitService {
    async createAndStoreVisit(visitData: PatientVisitModel): Promise<any> {
        loggerService.info('VisitService.createAndStoreVisit called.');

        try {
            let patient = await PatientRepository.getByExternalId(visitData?.patient?.id ?? '');
            if (!patient && visitData?.patient) {
                const apiPatientData: PatientModel = {
                    ...visitData.patient,
                    gender: formatGenderForAPI(visitData?.patient?.gender) ?? undefined,
                    id: undefined,
                    hospitalPatientId: visitData?.patient?.id ? String(visitData.patient.id) : undefined,
                };
                const response = await PatientClient.registerPatient(apiPatientData);
                patient = { innovxcare_id: response?.data?.[0]?.id };

                const patientToSave: PatientModel = {
                    ...visitData?.patient,
                    innovxcareId: patient?.innovxcare_id,
                };
                const localPatientId = await PatientRepository.create(patientToSave);
                patient = {
                    ...patient,
                    id: localPatientId,
                };
            }
            const apiVisitData: PatientVisitModel = {
                ...visitData,
                patient: {
                    id: patient?.innovxcare_id,
                }
            };

            const response = await PatientClient.createVisit(apiVisitData);
            const innovxcare_id = response?.data?.[0]?.id;

            const visitToSave: PatientVisitModel = {
                ...visitData,
                patientVisit: {
                    ...visitData.patientVisit,
                    innovxcareId: innovxcare_id,
                },
                patient: {
                    innovxcareId: patient?.innovxcare_id,
                    id: patient?.id,
                }
            };
            await VisitRepository.create(visitToSave);
            return response;
        } catch (error) {
            loggerService.error(`VisitService: createAndStoreVisit, Failed to store visit locally: ${inspect(error)}`);
            throw error;
        }
    }

    async cancelVisit(data: CancelVisitModel): Promise<any> {
        loggerService.info('VisitService.cancelVisit called.');

        try {
            let { visitId } = data;
            const { patientId } = data;
            const existingPatient = patientId ? await PatientRepository.getByExternalId(patientId) : null;
            if (!existingPatient) {
                loggerService.warn(`VisitService.cancelVisit: No patient found with ID ${patientId}`);
                throw new Error(`No patient found with ID ${patientId}`);
            }
            const existingVisit = visitId ? await VisitRepository.getByExternalId(visitId) : null;
            if (existingVisit) {
                visitId = existingVisit?.innovxcare_id ?? visitId;
            } else{
                loggerService.warn(`VisitService.cancelVisit: No visit found with ID ${visitId} for patient ID ${patientId}`);
                throw new Error(`No visit found with ID ${visitId} for patient ID ${patientId}`);
            }
            loggerService.info(`VisitService.cancelVisit: Sending cancel request for visit ID ${visitId} and patient ID ${patientId}`);
            const response = await PatientClient.cancelVisit(visitId);
            const visitIdToUpdate = response?.data?.deactivatedVisitIds?.[0]?.id ?? null;
            const worklistIdsToUpdate = response?.data?.deletedWorklistIds?.map((item: { id: string }) => item.id) ?? [];
            if (visitIdToUpdate) {
                await VisitRepository.updateVisit(existingVisit.id ?? '', {
                    isActive: false,
                });
            }

            if (worklistIdsToUpdate.length > 0) {
                for (const worklistId of worklistIdsToUpdate) {
                    await WorklistRepository.updateWorklist(worklistId, {
                        isDeleted: true,
                    });
                }
            }

            return response;
        } catch (error) {
            loggerService.error(`VisitService: cancelVisit, Failed to cancel visit: ${inspect(error)}`);
            throw error;
        }
    }
}
export default new VisitService();
