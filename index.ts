/**
 * @file  index.ts
 * @description Index page to start all the servers.
 * @author Quest-Global
 */

import { startFHIRServer } from './router-manager/hl7-manager/fhir-manager/server';
import { startHL7Server } from './router-manager/hl7-manager/hl7-2x-manager/server';
import { startOrthancServer } from './router-manager/orthanc-manager/server';
import { ensureOrthancReady } from './router-manager/orthanc-manager/orthanc-starter-stop/starter-stoper';
import { isLabmatConfigured, startLabmatServer } from './router-manager/labmat-manager/server';
import LabmatOrderQueue from './router-manager/labmat-manager/worker/labmat-order-queue';
import { vendorReportRetryQueue } from './router-manager/reports-manager/queues/vendor-report-retry.queue';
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
import path from 'node:path';
import os from 'node:os';
import { startModalitySync } from './service/control/modality-sync';
import { windowsServiceConfig } from './service/control/service-actions';
import { setTimeout as delay } from 'node:timers/promises';
import { startConnectivityServer } from './service/control/connectivity-server';
import { connectivityStatus, refreshConnectivity, routerEndpointInfo } from './service/control/local-diagnostics';
import { sendSupportLogs } from './service/control/support-logs';
import { checkForStartupUpdate } from './service/control/router-update';
import { ENVIRONMENT } from './router-manager/configuration-manager';
import { validateStartupConfig } from './router-manager/configuration-manager/startup-validation';
import { secretStoreNotices } from './router-manager/configuration-manager/secret-store';
import { AuthClient } from './router-manager/api-manager';
import { beginReport, check, endReport, report } from './router-manager/utilities/startup-report';
import { getVendorApiSources } from './router-manager/vendor-api-manager/services/vendor-order.service';
import { startRadioPolling } from './router-manager/radio/radio-polling';
import { startRouterHeartbeat } from './router-manager/heartbeat/heartbeat-service';
import { acquireRouterSingleton } from './router-manager/utilities/router-singleton';

async function InitializingDB() {
    try {
        await initDb();
        report('ok', 'Database', ENVIRONMENT.LOCAL_DB_PATH || 'default location (~/.spark-dicom-router/local-db)');

        // Restore and initialize queues
        await FHIRMessageQueue.initialize();
        await HL7MessageQueue.initialize();
        await OrthancStableSeriesQueue.initialize();
        await reportProcessingQueue.initialize();
        await reportDeliveryQueue.initialize();
        await vendorReportRetryQueue.initialize();
        await LabmatOrderQueue.initialize();
        await VendorOrderQueue.initialize();
        startTrasherSystem();
    } catch (error) {
        report('fail', 'Database', (error as Error)?.message ?? 'initialisation failed');
        loggerService.error(`Failed to initialize DB: ${inspect(error)}`);
        throw error;
    }
}

async function startAllServers(): Promise<boolean> {
    // Before the servers, so a router whose startup fails still reports that to the cloud.
    startRouterHeartbeat();

    try {
        await check('Orthanc', ENVIRONMENT.ORTHANC_STATUS_URL ?? '(no ORTHANC_STATUS_URL set)', async() => {
            await ensureOrthancReady();
            return true;
        });
        await check('SPARK backend', ENVIRONMENT.SERVER_API_URL ?? '(no SERVER_API_URL set)', async() => Boolean(await AuthClient.getToken()));

        await startFHIRServer();
        report('ok', 'FHIR listener', `port ${ENVIRONMENT.FHIR_PORT ?? CONSTANT.FHIR.PORT}`);

        await startHL7Server();
        report('ok', 'HL7 listener', `port ${ENVIRONMENT.HL7_PORT ?? CONSTANT.HL7.PORT}`);

        await startOrthancServer();
        report('ok', 'Orthanc manager', `port ${ENVIRONMENT.ORTHANC_MANAGER_PORT ?? CONSTANT.ORTHANC.PORT}`);

        // Labmat is push-based, so its listener only goes up where Labmat is configured.
        if (isLabmatConfigured()) {
            await startLabmatServer();
            report('ok', 'Labmat listener', `port ${ENVIRONMENT.LABMAT_PORT ?? CONSTANT.LABMAT.PORT}`);
        } else {
            report('skip', 'Labmat listener', 'not configured (no API key)');
        }

        // Polls any configured VENDOR_API source; no-op when none is configured.
        startVendorApiPolling();
        const vendors = getVendorApiSources();
        if (vendors.length) {
            const interval = vendors[0].POLL_INTERVAL_MS ?? CONSTANT.VENDOR_API.POLL_INTERVAL_MS;
            report('ok', 'Vendor polling', `${vendors.map((v) => v.VENDOR).join(', ')} every ${interval / 1000}s`);
        } else {
            report('skip', 'Vendor polling', 'no VENDOR_API source configured');
        }

        // Polls the legacy RIS. Gated because, unlike the servers above, this dials an
        // external box — without a RADIO source and DB details it would retry forever.
        if (ENVIRONMENT.CONFIGURATION_SERVICE?.SOURCES?.some((src) => src.TYPE === CONSTANT.RADIO.SOURCE) && ENVIRONMENT.RADIO_DB_HOST && ENVIRONMENT.RADIO_DB_NAME) {
            startRadioPolling();
            report('ok', 'RIS polling', `${ENVIRONMENT.RADIO_DB_HOST}/${ENVIRONMENT.RADIO_DB_NAME}`);
        } else {
            report('skip', 'RIS polling', 'no RADIO source or DB details configured');
        }
        return true;
    } catch (error) {
        report('fail', 'Startup', (error as Error)?.message ?? 'one or more servers failed');
        loggerService.error(`Failed to start one or more servers: ${inspect(error)}`);
        return false;
    }
}

async function checkUpdatesAfterStartup(): Promise<void> {
    const port = ENVIRONMENT.ORTHANC_MANAGER_PORT ?? CONSTANT.ORTHANC.PORT;
    const url = `http://127.0.0.1:${port}${CONSTANT.ROUTER_HEALTH_CHECK.HEALTH_ENDPOINT}`;
    for (let attempt = 0; attempt < 5; attempt++) {
        try {
            const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(1000) });
            if (response.ok && await response.text() === 'Router is healthy.') {
                await checkForStartupUpdate(path.dirname(process.execPath));
                return;
            }
        } catch {
            // The listener may still be starting.
        }
        await delay(250, undefined, { ref: false });
    }
}

async function bootstrap(): Promise<void> {
    // R-18 (R1-5816): stop with a clear message instead of starting half-configured.
    const configErrors = validateStartupConfig(ENVIRONMENT);
    if (configErrors.length) {
        for (const message of configErrors) console.error(`Configuration error: ${message}`);
        loggerService.error(`Router not started. Configuration errors: ${configErrors.join(' ')}`);
        process.exit(1);
    }

    const logFile = loggerService.logFilePath;
    beginReport();
    report('ok', 'Configuration', `${process.env.HOME ?? '~'}/.spark-dicom-router/config.json`);
    // R1-5800: the secret store runs before the logger exists, so its warnings only reached the console,
    // which launchd and WinSW do not keep. Write them to the router log as well.
    for (const message of secretStoreNotices) loggerService.warn(message);
    if (secretStoreNotices.length) report('skip', 'Secret protection', `${secretStoreNotices.length} warning(s), see log`);

    const singleton = await acquireRouterSingleton({
        managerPort: ENVIRONMENT.ORTHANC_MANAGER_PORT ?? CONSTANT.ORTHANC.PORT,
    });
    if (singleton && !singleton.owned) {
        report('ok', 'Router singleton', `already running (PID ${singleton.status.pid}, started ${singleton.status.startedAt})`);
        // Exit, don't return: modules start setInterval pollers at import time, so a returned
        // duplicate kept polling and (relaunched by the health-checker) left a window open each time.
        process.exit(0);
    }
    if (singleton?.owned) report('ok', 'Router singleton', `acquired (PID ${singleton.status.pid})`);

    try {
        await InitializingDB();
    } catch {
        endReport(logFile);
        // Don't advertise a healthy router or accept DICOM when its local
        // database upgrade did not complete. The service manager can retry it.
        process.exit(1);
    }
    const started = await startAllServers();
    endReport(logFile);
    if (!started) {
        // Do not leave a partially started listener alive. WinSW must observe a
        // failed child so it can record the clear bind error and apply its
        // normal restart policy.
        process.exit(1);
    }
    if (started && process.env.IXC_ROUTER_MANAGED_SERVICE === '1') {
        void checkUpdatesAfterStartup();
        const configPath = process.platform === 'win32' ? windowsServiceConfig
            : path.join(os.homedir(), CONSTANT.CONFIGURATION.DEFAULT_CONFIG_DIR_NAME, 'config.json');
        startModalitySync(configPath, path.join(path.dirname(process.execPath), 'update-status'),
            () => loggerService.warn('Could not process the local modality sync queue.'),
            (attempt, _warningAttempt, reason) => loggerService.warn(`Modality sync attempt ${attempt} failed: ${reason}`));
        void startConnectivityServer(path.join(path.dirname(process.execPath), 'update-status'), () => connectivityStatus({ ...ENVIRONMENT }),
            (target, snapshot) => refreshConnectivity({ ...ENVIRONMENT }, target, snapshot),
            (files) => sendSupportLogs(
                { ...ENVIRONMENT },
                path.join(os.homedir(), CONSTANT.CONFIGURATION.DEFAULT_CONFIG_DIR_NAME),
                files,
            ),
            () => routerEndpointInfo({ ...ENVIRONMENT }))
            .catch(() => loggerService.warn('The local connectivity status panel is unavailable.'));
    }
}

bootstrap();
