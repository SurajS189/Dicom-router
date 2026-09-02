/**
 * @file  index.ts
 * @description Index page to start all the servers.
 * @author Quest-Global
 */

import { startFHIRServer } from './router-manager/hl7-manager/fhir-manager/server';
import { startHL7Server } from './router-manager/hl7-manager/hl7-2x-manager/server';
import { startOrthancServer } from './router-manager/orthanc-manager/server';
import { isLabmatConfigured, startLabmatServer } from './router-manager/labmat-manager/server';
import LabmatOrderQueue from './router-manager/labmat-manager/worker/labmat-order-queue';
import VendorOrderQueue from './router-manager/vendor-api-manager/workers/vendor-order-queue';
import { startVendorApiPolling } from './router-manager/vendor-api-manager/workers/vendor-poll.worker';
import { inspect } from 'util';
import { loggerService, CONSTANT } from './router-manager/utilities';
import FHIRMessageQueue from './router-manager/hl7-manager/fhir-manager/worker/fhir-message-queue';
import HL7MessageQueue from './router-manager/hl7-manager/hl7-2x-manager/worker/hl7-message-queue';
import { OrthancStableSeriesQueue } from './router-manager/orthanc-manager/s3-manager/workers/stable-series.queue';
import { startTrasherSystem } from './router-manager/utilities/trasher';
import { reportProcessingQueue } from './router-manager/reports-manager/queues/retrieve-reports.queue';
import { reportDeliveryQueue } from './router-manager/reports-manager/queues/report-delivery.queue';
import { initDb } from './router-manager/db-manager/knex';
import net from 'net';
import { ENVIRONMENT } from './router-manager/configuration-manager';

async function InitializingDB() {
    try {
        await initDb();
        loggerService.startup(`Local database ready: ${ENVIRONMENT.LOCAL_DB_PATH || 'default location'}`);

        // Restore and initialize queues
        await FHIRMessageQueue.initialize();
        await HL7MessageQueue.initialize();
        await OrthancStableSeriesQueue.initialize();
        await reportProcessingQueue.initialize();
        await reportDeliveryQueue.initialize();
        await LabmatOrderQueue.initialize();
        await VendorOrderQueue.initialize();
        startTrasherSystem();
    } catch (error) {
        loggerService.error(`Failed to initialize DB: ${inspect(error)}`);
    }
}

const isPortInUse = (port: number): Promise<boolean> =>
    new Promise((resolve) => {
        const socket = net.connect(port);
        socket.setTimeout(CONSTANT.IS_PORT_IN_USE_TIMEOUT);
        socket.once('connect', () => {
            socket.destroy();
            resolve(true);
        });
        socket.once('error', () => {
            socket.destroy();
            resolve(false);
        });
        socket.once('timeout', () => {
            socket.destroy();
            resolve(false);
        });
    });

async function checkIfRouterAlreadyRunning(): Promise<boolean> {
    const ports = [
        ENVIRONMENT.FHIR_PORT ?? CONSTANT.FHIR.PORT,
        ENVIRONMENT.HL7_PORT ?? CONSTANT.HL7.PORT,
        ENVIRONMENT.ORTHANC_MANAGER_PORT ?? CONSTANT.ORTHANC.PORT,
    ];
    if (isLabmatConfigured()) {
        ports.push(ENVIRONMENT.LABMAT_PORT ?? CONSTANT.LABMAT.PORT);
    }

    if ((await Promise.all(ports.map(isPortInUse))).some(Boolean)) {
        console.info('DICOM Router appears to be already running. Check the ports: ', ports.join(', '));
        return true;
    }

    loggerService.startup(`Ports free: ${ports.join(', ')}`);

    return false;
}

async function startAllServers(): Promise<void> {
    try {
        loggerService.startup('Starting all servers');

        await startFHIRServer();
        loggerService.startup(`  FHIR    listening on ${ENVIRONMENT.FHIR_PORT ?? CONSTANT.FHIR.PORT}`);

        await startHL7Server();
        loggerService.startup(`  HL7     listening on ${ENVIRONMENT.HL7_PORT ?? CONSTANT.HL7.PORT}`);

        await startOrthancServer();
        loggerService.startup(`  Orthanc manager listening on ${ENVIRONMENT.ORTHANC_MANAGER_PORT ?? CONSTANT.ORTHANC.PORT}`);

        // Labmat is push-based, so its listener only goes up where Labmat is configured.
        if (isLabmatConfigured()) {
            await startLabmatServer();
            loggerService.startup(`  Labmat  listening on ${ENVIRONMENT.LABMAT_PORT ?? CONSTANT.LABMAT.PORT}`);
        } else {
            loggerService.startup('  Labmat  not started (no API key configured)');
        }

        // Polls any configured VENDOR_API source; no-op when none is configured.
        startVendorApiPolling();

        loggerService.startup(`Backend: ${ENVIRONMENT.SERVER_API_URL}`);
        loggerService.startup('Router is up. Detailed activity goes to the log file, not this terminal.');
    } catch (error) {
        loggerService.error(`Failed to start one or more servers: ${inspect(error)}`);
    }
}

async function bootstrap(): Promise<void> {
    const logFile = loggerService.logFilePath;
    if (logFile) {
        // Printed before anything can fail: on a packaged build this is the only
        // pointer an operator gets to where the real diagnostics are being written.
        console.info(`Logging to ${logFile}`);
    }

    if (await checkIfRouterAlreadyRunning()) {
        return;
    }

    await InitializingDB();
    await startAllServers();
}

bootstrap();
