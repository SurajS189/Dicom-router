/**
 * @file  [server.ts]
 * @description Index page to start the Orthanc Manager.
 * @author Quest-Global
 */

import express from 'express';
import orthancImageHandlerRoutes from './image-handler/routes/index';
import './orthanc-starter-stop/starter-stoper';
import './mwl-manager/workers/retrieve-worklist-data.worker';
import '../reports-manager/workers/retrieve-reports.worker';
import { ENVIRONMENT } from '../configuration-manager';
import { CONSTANT, loggerService } from '../utilities';
import { apiKeyAuth, sha256Hex } from '../utilities/api-key-auth';
import { OrthancClient } from '../api-manager/orthanc-client';

const app = express();
// R-04 (R1-5812): only the router's own Orthanc calls /orthanc-handler. Its Lua script sends the router's Orthanc
// API password as X-API-Key (RouterWebhookKey in orthanc.json), so nothing has to be provisioned per site.
const requireOrthancWebhookKey = apiKeyAuth(() => [ENVIRONMENT.ORTHANC_API_PASSWORD ? sha256Hex(ENVIRONMENT.ORTHANC_API_PASSWORD) : undefined]);
const PORT = ENVIRONMENT.ORTHANC_MANAGER_PORT ?? CONSTANT.ORTHANC.PORT;
const ORTHANC_HEALTH_TIMEOUT_MS = 1000;

/** True when Orthanc answers within the timeout, so a hung Orthanc cannot hang /health. */
async function isOrthancUp(): Promise<boolean> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(false), ORTHANC_HEALTH_TIMEOUT_MS);
    });
    try {
        return await Promise.race([OrthancClient.checkOrthancStatus().catch(() => false), timeout]);
    } finally {
        clearTimeout(timer);
    }
}

export async function startOrthancServer(): Promise<void> {
    //middleware setup
    app.use(express.json());
    app.use(express.urlencoded({ extended: true }));

    //routes
    app.get('/', (req: any, res: any) => {
        res.send('Orthanc Manager Router Path.');
    });

    // The body stays exactly 'Router is healthy.': index.ts, service-actions and the health-checker compare it.
    // Orthanc state goes in a header (R-18, R1-5816).
    app.get('/health', async(req: any, res: any) => {
        res.set('X-Orthanc-Status', (await isOrthancUp()) ? 'up' : 'down');
        res.send('Router is healthy.');
    });

    // Routes for orthanc image handler (stable-series webhook from the Lua script).
    app.use('/orthanc-handler', requireOrthancWebhookKey, orthancImageHandlerRoutes);

    // R-12: only Orthanc on this host calls this API, so it listens on loopback unless configured otherwise.
    const host = ENVIRONMENT.ORTHANC_MANAGER_BIND_ADDRESS || '127.0.0.1';
    await new Promise<void>((resolve, reject) => {
        const server = app.listen(PORT, host);
        server.once('listening', () => {
            loggerService.info(`Orthanc Router Server listening on ${host}:${PORT}`);
            resolve();
        });
        server.once('error', (error) => reject(new Error(`Orthanc manager cannot bind ${host}:${PORT}: ${error.message}`)));
    });
}
