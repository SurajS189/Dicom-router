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
import { ConfigurationSource } from './router-manager/models-manager/configuration-service.model';

async function InitializingDB() {
    try {
        await initDb();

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

    return false;
}

async function startAllServers(): Promise<void> {
    try {
        loggerService.info('Starting all servers');
        await startFHIRServer();
        await startHL7Server();
        await startOrthancServer();
        // Labmat is push-based, so its listener only goes up where Labmat is configured.
        if (isLabmatConfigured()) {
            await startLabmatServer();
        } else {
            loggerService.info('LABMAT: no API key configured — ingestion server not started');
        }
        // Polls any configured VENDOR_API source; no-op when none is configured.
        startVendorApiPolling();
    } catch (error) {
        loggerService.error(`Failed to start one or more servers: ${inspect(error)}`);
    }
}

/** 
 * The import is DYNAMIC on purpose. `radio-client.ts` reads config.json and pulls in the
 * `mssql` driver at module-load time, so a static import would run both on every router —
 * including sites with no RIS, where it would throw during startup. Failure here is
 * logged and swallowed: a missing/unreachable RIS must never stop HL7/FHIR/Orthanc.
 */
async function startRadioPoller(): Promise<void> {
    const hasRadioSource = ENVIRONMENT.CONFIGURATION_SERVICE?.SOURCES?.some((src: ConfigurationSource) => src.TYPE === CONSTANT.RADIO.SOURCE);

    if (!hasRadioSource) {
        return;
    }

    if (!ENVIRONMENT.RADIO_DB_HOST || !ENVIRONMENT.RADIO_DB_NAME) {
        loggerService.warn('RADIO source is configured but RADIO_DB_HOST/RADIO_DB_NAME are missing; poller not started');
        return;
    }

    try {
        const { startRadioPolling } = await import('./router-manager/radio/radio-polling');
        startRadioPolling();
    } catch (error) {
        loggerService.error(`Failed to start RADIO poller: ${inspect(error)}`);
    }
}

async function bootstrap(): Promise<void> {
    if (await checkIfRouterAlreadyRunning()) {
        return;
    }

    await InitializingDB();
    await startAllServers();
    await startRadioPoller();
}

bootstrap();
