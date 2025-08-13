/**
 * @file  index.ts
 * @description Index page to start all the servers.
 * @author Quest-Global  
 */

import './env';
import { startFHIRServer } from "./routerManager/hl7Manager/fhirManager/server";
import { startHL7Server } from "./routerManager/hl7Manager/hl72xManager/server";
import { startOrthancServer } from "./routerManager/orthancManager/server";
import { fileURLToPath } from 'url';
import { loggerService } from './routerManager/utilities';
const __filename = fileURLToPath(import.meta.url);
const logger = loggerService.createLogger(__filename);

async function startAllServers(): Promise<void> {
    try {
        logger.info('Starting all servers');
        await startFHIRServer();
        await startHL7Server();
        await startOrthancServer();
    } catch (error) {
        logger.error("Failed to start one or more servers: " + error);
    }
}

startAllServers();
