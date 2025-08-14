/**
 * @file  index.ts
 * @description Index file to export all database services.
 * @author Quest-Global  
 */

import PatientService from './patient-service';
import PatientVisitService from './patient-visit-service';
import WorklistService from './worklist-service';

export {
  PatientService,
  PatientVisitService,
  WorklistService
};
