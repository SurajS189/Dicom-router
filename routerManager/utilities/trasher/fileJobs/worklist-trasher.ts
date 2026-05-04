/**
 * @file  worklist-trasher.ts
 * @description Generates worklist file cleanup jobs.
 * @author Quest-Global
 */

import { ENVIRONMENT } from '../../../configuration-manager';
import { TrasherModel } from '../../../models-manager';
import { cleanupOldWorklistFiles } from '../../../orthanc-manager/mwl-manager/workers/retrieve-worklist-data.worker';

export const OldWorklistFilesTrasherJob: TrasherModel = {
    name: 'old_worklist_file_cleanup',
    schedule: ENVIRONMENT.TRASHER_CRON_SCHEDULE,

    async run() {
        await cleanupOldWorklistFiles();
    },
};
