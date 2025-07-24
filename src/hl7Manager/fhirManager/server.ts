/**
 * @file  [server.ts]
 * @description Index page to start the Fhir Server.
 * @author Quest-Global  
 */

import express from 'express';
const app = express();
const PORT: number = parseInt(process.env.FHIR_PORT ?? '3000', 10) || 3000 ;

import commonFhirRoutes from './routes/common.route';

export async function startFHIRServer(): Promise<void> {

  //middleware setup
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  //routes
  app.get('/', (req: any, res: any) => {
    res.send('Hello from Router');
  });

  app.use('/fhir', commonFhirRoutes);

  app.listen(PORT, () => {
    console.log(`FHIR Router Server listening on port ${PORT}`);
  });

}