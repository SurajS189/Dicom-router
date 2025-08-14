/**
 * @file  worklist-service.ts
 * @description Provides methods to interact with the worklist table in the database.
 * @author Quest-Global  
 */

import { ENVIRONMENT } from '../../configurationManager';
import { TABLES } from '../../utilities';
import knex from '../client';

class WorklistService {
    async getByStatus(status: any, returnFields: string[] = ['*'], limit: number = 1): Promise<any> {
        console.log(`WorklistService.getByStatus called`);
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
        console.log(`WorklistService.updateStatusById called`);
        return knex(`${ENVIRONMENT.DATABASE_SCHEMA}.${TABLES.WORKLIST}`)
            .update({ status: newStatus } as any)
            .where({ id : worklistID} as any);
    }
}

export default new WorklistService();
