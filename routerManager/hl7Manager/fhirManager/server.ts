/**
 * @file  server.ts
 * @description Index page to start the Fhir Server.
 * @author Quest-Global
 */

import express from 'express';
import commonFhirRoutes from './routes/common.route';
import { ENVIRONMENT } from '../../configurationManager';
import { CONSTANT } from '../../utilities';

const app = express();
const PORT: number = parseInt(ENVIRONMENT.FHIR_PORT ?? CONSTANT.FHIR.PORT, CONSTANT.STRING_BASE) || Number(CONSTANT.FHIR.PORT);

export async function startFHIRServer(): Promise<void> {

    //middleware setup
    app.use(express.json());
    app.use(express.urlencoded({ extended: true }));

    //routes
    app.get('/', (req: any, res: any) => {
        res.send('Hello from Router');
    });
    /* Route for FHIR */
    app.use('/fhir', commonFhirRoutes);

    app.listen(PORT, () => {
        console.log(`FHIR Router Server listening on port ${PORT}`);
    });

}
