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

class WorklistService {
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

    async updateStatusById(worklistID: string, newStatus: string): Promise<any> {
        logger.info(`WorklistService.updateStatusById called`);
        return knex(`${ENVIRONMENT.DATABASE_SCHEMA}.${TABLES.WORKLIST}`)
            .update({ status: newStatus } as any)
            .where({ id: worklistID } as any);
    }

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
