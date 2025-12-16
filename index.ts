/**
 * @file  index.ts
 * @description Index page to start all the servers.
 * @author Quest-Global
 */

import { startFHIRServer } from './routerManager/hl7Manager/fhirManager/server';
import { startHL7Server } from './routerManager/hl7Manager/hl72xManager/server';
import { startOrthancServer } from './routerManager/orthancManager/server';
import { migrate } from './routerManager/dbManager/dbInfra/migrate';
import { dbPath } from './routerManager/dbManager/dbInfra/connection';
import { inspect } from 'util';
import { loggerService } from './routerManager/utilities';
import HL7MessageQueue from './routerManager/hl7Manager/hl72xManager/worker/hl7-message-queue';
import { OrthancStableSeriesQueue } from './routerManager/orthancManager/S3Manager/workers/stable-series.queue';
import { startTrasherSystem } from './routerManager/utilities/trasher';
import { reportProcessingQueue } from './routerManager/reportsManager/queues/retrive-reports.queue';

async function InitializingDB() {
    try {
        await migrate();
        loggerService.info(`Initializing DB ready at: ${inspect(dbPath)}`);

        // Restore and initialize queues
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

InitializingDB();
startAllServers();
startTrasherSystem();
