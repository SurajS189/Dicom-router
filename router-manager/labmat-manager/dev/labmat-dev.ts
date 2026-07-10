/**
 * @file  labmat-dev.ts
 * @description Standalone dev harness to test the Labmat endpoint in isolation.
 *              Boots ONLY: local DB + LabmatOrderQueue + Labmat server (port 3600).
 *              Does not start HL7/FHIR/Orthanc.
 *
 *              Run: npx tsx router-manager/labmat-manager/dev/labmat-dev.ts
 * @author Quest-Global
 */

// NOTE: import api-manager FIRST. The router has a pre-existing circular dependency
// (utilities barrel -> axios-instance -> auth-interceptor -> api-manager -> orthanc-client
// -> utilities). Importing api-manager first forces the utilities/CONSTANT module to fully
// initialize before orthanc-client reads it at module load, avoiding a startup crash.
import '../../api-manager';
import { initDb } from '../../db-manager/knex';
import { loggerService } from '../../utilities';
import { startLabmatServer } from '../server';
import LabmatOrderQueue from '../worker/labmat-order-queue';
import { inspect } from 'util';

// Keep the harness alive even when Layer 2 (backend call) fails — the real router
// has these guards in index.ts; the queue re-throws on backend errors and would
// otherwise crash this minimal process.
process.on('unhandledRejection', (err) => {
    loggerService.error(`Labmat dev harness: unhandledRejection: ${inspect(err)}`);
});
process.on('uncaughtException', (err) => {
    loggerService.error(`Labmat dev harness: uncaughtException: ${inspect(err)}`);
});

async function main() {
    await initDb();
    await LabmatOrderQueue.initialize();
    await startLabmatServer();
    loggerService.info('Labmat dev harness ready — POST to http://localhost:3600/v1/labmat/orders');
}

main().catch((err) => {
    loggerService.error(`Labmat dev harness failed to start: ${inspect(err)}`);
    process.exit(1);
});
