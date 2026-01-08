/**
 * @file  index.ts
 * @description Initializes the Trasher system, loads all cleanup jobs.
 * @author Quest-Global
 */

import loggerService from '../logger';
import { TrasherScheduler } from './trasher-scheduler';

export function startTrasherSystem() {
    const scheduler = new TrasherScheduler();
    loggerService.info('Running Trasher System...');
    scheduler.loadDbJobs();
    scheduler.loadFileJobs();
    scheduler.loadOrthancJobs();

    scheduler.start();
}
