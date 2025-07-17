/**
 * @file hl7Manager/data/patient_repository.ts
 * @description Repository to get patient data from common service
 * @author Quest-Global 
 */

const patientData = {
    '12345': {
        id: '12345',
        lastName: 'DOE',
        firstName: 'JOHN',
        dob: '19800515', // YYYYMMDD
        gender: 'M',
        address: '123 Main St^^Anytown^TS^12345',
        phone: '(555)555-1000'
    },
    '67890': {
        id: '67890',
        lastName: 'SMITH',
        firstName: 'JANE',
        dob: '19921122',
        gender: 'F',
        address: '456 Oak Ave^^Somecity^NY^67890',
        phone: '(555)555-2000'
    },
    'PATID001': { 
        id: 'PATID001',
        lastName: 'FINDER',
        firstName: 'PAUL',
        dob: '19750301',
        gender: 'M',
        address: '789 Query Rd^^Testville^QA^98765',
        phone: '(555)555-3000'
    }
};

/**
 * Fetches patient data by ID from the mock repository.
 * @param {string} patientId - The ID of the patient to fetch.
 * @returns {object | undefined} The patient data object or undefined if not found.
 */
export function getPatientById(patientId) {
    console.log(`Repository: Attempting to fetch patient with ID: ${patientId}`);
    return patientData[patientId];
}
