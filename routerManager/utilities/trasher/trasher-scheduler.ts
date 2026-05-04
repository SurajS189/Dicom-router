/**
 * @file  trasher-scheduler.ts
 * @description  TrasherScheduler is responsible for registering, managing, and executing all cleanup jobs in the system.
 * @author Quest-Global
 */

import { ENVIRONMENT } from '../../configuration-manager';
import { TrasherModel } from '../../models-manager';
import { generateDbTrasherJobs } from './db-jobs/table-trasher';
import { LogsTrasherJob } from './file-jobs/log-trasher';
import { OldWorklistFilesTrasherJob } from './file-jobs/worklist-trasher';
import { OrthancStudyTrasherJob } from './orthanc-jobs/studies-trasher';
import { trasherQueue } from './trasher-queue';
import cron from 'node-cron';

export class TrasherScheduler {
    private jobs: TrasherModel[] = [];

    /**
     * Registers one or more cleanup jobs.
     *
     * @param job - A single TrasherModel object or an array of them.
     */
    register(job: TrasherModel | TrasherModel[]) {
        if (Array.isArray(job)) this.jobs.push(...job);
        else this.jobs.push(job);
    }

    /**
     * Loads database cleanup jobs (tables, message queues, etc.)
     */
    loadDbJobs() {
        if (ENVIRONMENT.TURN_ON_TRASHER) {
            this.register(generateDbTrasherJobs());
        }
    }

    /**
     * Loads file cleanup jobs such as MWL files and log files.
     */
    loadFileJobs() {
        if (ENVIRONMENT.TURN_ON_TRASHER) {
            this.register(OldWorklistFilesTrasherJob);
            this.register(LogsTrasherJob);
        }
    }

    /**
     * Loads Orthanc cleanup jobs (e.g., deleting old studies).
     */
    loadOrthancJobs() {
        if (ENVIRONMENT.TURN_ON_TRASHER) {
            this.register(OrthancStudyTrasherJob);
        }
    }

    start() {
        for (const job of this.jobs) {
            // Run immediately
            trasherQueue
                .add(() => job.run())
                .catch((err) => {
                    console.error(`Immediate run failed for job ${job.name}:`, err);
                });

            // Cron scheduled run
            if (!cron.validate(job.schedule)) {
                console.error(`Invalid cron schedule for job ${job.name}: ${job.schedule}`);
                continue;
            }

            cron.schedule(job.schedule, () => {
                trasherQueue
                    .add(() => job.run())
                    .catch(err => {
                        console.error(`Scheduled run failed for job ${job.name}:`, err);
                    });
            });

        }
    }
}
