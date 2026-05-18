/**
 * @file  index.ts
 * @description Index page to start all the servers.
 * @author Quest-Global
 */

import { startFHIRServer } from './router-manager/hl7-manager/fhir-manager/server';
import { startHL7Server } from './router-manager/hl7-manager/hl7-2x-manager/server';
import { startOrthancServer } from './router-manager/orthanc-manager/server';
import { inspect } from 'util';
import { loggerService } from './router-manager/utilities';
import FHIRMessageQueue from './router-manager/hl7-manager/fhir-manager/worker/fhir-message-queue';
import HL7MessageQueue from './router-manager/hl7-manager/hl7-2x-manager/worker/hl7-message-queue';
import { OrthancStableSeriesQueue } from './router-manager/orthanc-manager/s3-manager/workers/stable-series.queue';
import { startTrasherSystem } from './router-manager/utilities/trasher';
import { reportProcessingQueue } from './router-manager/reports-manager/queues/retrieve-reports.queue';
import { initDb } from './router-manager/db-manager/knex';

async function InitializingDB() {
    try {
        await initDb();

        // Restore and initialize queues
        await FHIRMessageQueue.initialize();
        await HL7MessageQueue.initialize();
        await OrthancStableSeriesQueue.initialize();
        await reportProcessingQueue.initialize();
        startTrasherSystem();
    } catch (error) {
        loggerService.error(`Failed to initialize DB: ${inspect(error)}`);
    }
}

async function startAllServers(): Promise<void> {
    try {
        loggerService.info('Starting all servers');
        await startFHIRServer();
        await startHL7Server();
        await startOrthancServer();
    } catch (error) {
        loggerService.error(`Failed to start one or more servers: ${inspect(error)}`);
    }
}

async function bootstrap(): Promise<void> {
    await InitializingDB();
    await startAllServers();
}

bootstrap();
