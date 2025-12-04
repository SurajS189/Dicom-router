/**
 * @file  studies-trasher.ts
 * @description Generates orthanc studies cleanup jobs.
 * @author Quest-Global
 */

import { CONSTANT, loggerService } from '../..';
import { OrthancClient } from '../../../apiManager';
import { ENVIRONMENT } from '../../../configurationManager';
import { TrasherModel } from '../../../modelsManager';

export const OrthancStudyTrasherJob: TrasherModel = {
    name: 'orthanc_cleanup',
    schedule: 24 * 60 * 60 * 1000, // once daily
    async run() {
        const studyIds = await OrthancClient.fetchStudies();

        const now = Date.now();

        for (const studyId of studyIds) {
            const study = await OrthancClient.fetchStudyDetails(studyId);

            const studyDateString = study.MainDicomTags?.StudyDate;

            if (!studyDateString) continue;

            const year = parseInt(studyDateString.substring(0, 4));
            const month = parseInt(studyDateString.substring(4, 6)) - 1;
            const day = parseInt(studyDateString.substring(6, 8));

            const studyDate = new Date(year, month, day);
            const ageDays = (now - studyDate.getTime()) / (1000 * 60 * 60 * 24);

            if (ageDays > (ENVIRONMENT.ORTHANC_DATA_RETENTION_DAYS || CONSTANT.ORTHANC.DATA_RETENTION_DAYS)) {
                loggerService.info(`Deleting study ${studyId} (${studyDateString}) - age ${ageDays.toFixed(1)} days`);

                await OrthancClient.deleteStudies(studyId);
            }
        }
    },
};
