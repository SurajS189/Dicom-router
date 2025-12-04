/**
 * @file  worklist-trasher.ts
 * @description Generates worklist file cleanup jobs.
 * @author Quest-Global
 */

import { TrasherModel } from '../../../modelsManager';
import { cleanupOldWorklistFiles } from '../../../orthancManager/MWLManager/workers/retriveWorklistData.worker';

export const OldWorklistFilesTrasherJob: TrasherModel = {
    name: 'old_worklist_file_cleanup',
    schedule: 24 * 60 * 60 * 1000, // run every 24 hours

    async run() {
        await cleanupOldWorklistFiles();
    },
};
