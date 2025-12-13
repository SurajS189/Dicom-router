/**
 * @file  studies-trasher.ts
 * @description Generates orthanc studies cleanup jobs.
 * @author Quest-Global
 */

import { CONSTANT, loggerService, parseDate } from '../..';
import { OrthancClient } from '../../../apiManager';
import { ENVIRONMENT } from '../../../configurationManager';
import { TrasherModel } from '../../../modelsManager';

export const OrthancStudyTrasherJob: TrasherModel = {
    name: 'orthanc_cleanup',
    schedule: ENVIRONMENT.TRASHER_SHEDULE_INTERVAL_MS,
    async run() {
        try {
            const studyIds = await OrthancClient.fetchStudies();

            const now = Date.now();

            for (const studyId of studyIds) {
                const study = await OrthancClient.fetchStudyDetails(studyId);

                const studyDate = parseDate(study.MainDicomTags?.StudyDate);

                if (!studyDate) {
                    loggerService.warn(`Skipping study ${studyId}: invalid StudyDate "${study.MainDicomTags?.StudyDate}"`);
                    continue;
                }

                const ageDays = (now - studyDate.getTime()) / (1000 * 60 * 60 * 24);

                if (ageDays > (ENVIRONMENT.ORTHANC_DATA_RETENTION_DAYS || CONSTANT.ORTHANC.DATA_RETENTION_DAYS)) {
                    loggerService.info(`Deleting study ${studyId} (${study.MainDicomTags?.StudyDate}) - age ${ageDays.toFixed(1)} days`);

                    await OrthancClient.deleteStudy(studyId);
                }
            }
        } catch (error) {
            loggerService.error(`OrthancStudyTrasherJob: run, Error during orthanc studies cleanup: ${error}`);
        }
    },
};
