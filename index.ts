/**
 * @file  [index.ts]
 * @description Index page to start all the servers.
 * @author Quest-Global  
 */

import { startFHIRServer } from "./src/hl7Manager/fhirManager/server";
import { startHL7Server } from "./src/hl7Manager/hl72xManager/server";

async function startAllServers(): Promise<void> {
    try {
        await startFHIRServer();
        await startHL7Server();
    } catch (e) {
        console.log("Failed to start one or more servers: " + e);
    }
}

startAllServers();
