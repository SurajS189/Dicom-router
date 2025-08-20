/**
 * @file  worklist-service.ts
 * @description Provides methods to interact with the worklist table in the database.
 * @author Quest-Global  
 */

import { ENVIRONMENT } from '../../configurationManager';
import { loggerService, TABLES } from '../../utilities';
import knex from '../client';
import { fileURLToPath } from 'url';
const __filename = fileURLToPath(import.meta.url);
const logger = loggerService.createLogger(__filename);

// Service class for handling worklist-related database operations.
class WorklistService {
   /**
   * Retrieves worklist records by status.
   *
   * @param {string} status - The status to filter by (e.g., 'notStarted').
   * @param {string[]} [returnFields=['*']] - The fields to return in the result.
   * @param {number} [limit=1] - Maximum number of records to return.
   * @returns {Promise<any>} - Return a promise.
   */
    async getByStatus(status: any, returnFields: string[] = ['*'], limit: number = 1): Promise<any> {
        logger.info(`WorklistService.getByStatus called`);
        const selectQuery = knex
            .select(...returnFields)
            .from(`${ENVIRONMENT.DATABASE_SCHEMA}.${TABLES.WORKLIST}`)
            .where({ status });
        if (limit !== undefined) {
            selectQuery.limit(limit);
        }
        return selectQuery;
    }

   /**
   * Updates the status of a specific worklist item by its ID.
   *
   * @param {string} worklistID - The ID of the worklist item.
   * @param {string} newStatus - The new status to apply (e.g., 'Scheduled').
   * @returns {Promise<any>} - Return a promise.
   */
    async updateStatusById(worklistID: string, newStatus: string): Promise<any> {
        logger.info(`WorklistService.updateStatusById called`);
        return knex(`${ENVIRONMENT.DATABASE_SCHEMA}.${TABLES.WORKLIST}`)
            .update({ status: newStatus } as any)
            .where({ id: worklistID } as any);
    }

   /**
   * Inserts a new worklist item into the database.
   *
   * @param {any} worklistItem - The worklist data to insert.
   * @param {string} returnFields - The fields to return after insertion.
   * @returns {Promise<any>} - Return a promise.
   */
    async create(worklistItem: any, returnFields: string) {
        try {
            logger.info(`WorklistService.create called :`);

            if (!worklistItem) throw new Error('worklist item is not present');
            const result = await knex.insert(worklistItem).into(`${ENVIRONMENT.DATABASE_SCHEMA}.${TABLES.WORKLIST}`).returning(returnFields);
            return result;
        } catch (error) {
            logger.error(`WorklistService.create: Error occurred :${error}`);
            throw error;
        }
    }
}

export default new WorklistService();
