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

function InitializingDB(){
    try {
        migrate();
        console.log('Initializing DB ready at:', dbPath);
    } catch (error) {
        console.error(`Failed to initialize DB: ${  error}`);
    }
}

async function startAllServers(): Promise<void> {
    try {
        console.log('Starting all servers');
        await startFHIRServer();
        await startHL7Server();
        await startOrthancServer();
    } catch (error) {
        console.error(`Failed to start one or more servers: ${  error}`);
    }
}

InitializingDB();
startAllServers();
