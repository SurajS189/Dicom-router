/**
 * @file  worklist-trasher.ts
 * @description Generates worklist file cleanup jobs.
 * @author Quest-Global
 */

import { ENVIRONMENT } from '../../../configurationManager';
import { TrasherModel } from '../../../modelsManager';
import { cleanupOldWorklistFiles } from '../../../orthancManager/MWLManager/workers/retriveWorklistData.worker';

export const OldWorklistFilesTrasherJob: TrasherModel = {
    name: 'old_worklist_file_cleanup',
    schedule: ENVIRONMENT.TRASHER_SHEDULE_INTERVAL_MS,

    async run() {
        await cleanupOldWorklistFiles();
    },
};
