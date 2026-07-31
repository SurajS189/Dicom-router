/**
 * @file  [repository-base.ts]
 * @description Base class for repository pattern using Knex
 * @author Quest-Global
 */

import { Knex } from 'knex';
import { runWithRetry } from '../utilities';

export abstract class RepositoryBase {
    protected knex: Knex;
    protected tableName: string;

    constructor(knex: Knex, tableName: string) {
        this.knex = knex;
        this.tableName = tableName;
    }

    async getFirst(where: any): Promise<any | null> {
        const row = await this.knex<any>(this.tableName).where(where).first();
        return row ?? null;
    }

    async getAll(where?: any): Promise<any[]> {
        const query = this.knex<any>(this.tableName);
        if (where) query.where(where);
        return query;
    }

    async insert(entity: any): Promise<any> {
        return runWithRetry(() => this.knex<any>(this.tableName).insert(entity).onConflict().ignore());
    }

    async update(where: any, entity: any): Promise<any> {
        return runWithRetry(() => this.knex<any>(this.tableName).where(where).update(entity));
    }

    async delete(where: any): Promise<any> {
        return runWithRetry(() => this.knex<any>(this.tableName).where(where).del());
    }
}
