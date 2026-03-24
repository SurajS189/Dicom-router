/**
 * @file  [worklists-interval-repository.ts]
 * @description DB operations for worklists_interval table
 */

import crypto from 'crypto';
import { loggerService } from '../../utilities';
import { inspect } from 'util';
import knex from '../knex';
import { RepositoryBase } from './repository-base';
import { runWithRetry } from '../utilities';

class WorklistsIntervalRepository extends RepositoryBase {
    constructor() {
        super(knex, 'worklists_interval');
    }

    /**
     * Inserts or updates a worklists interval entry.
     * If interval_name already exists, it updates the row instead of creating a duplicate.
     *
     * @param intervalName - Identifier for the interval
     * @param lastFetchedAt - ISO timestamp string
     */
    async insertOrUpdateInterval(intervalName: string, lastFetchedAt: string): Promise<void> {
        loggerService.info('WorklistsIntervalRepository.insertOrUpdateInterval called.');

        try {
            const id = crypto.randomUUID();

            await runWithRetry(() =>
                knex(this.tableName)
                    .insert({
                        id,
                        interval_name: intervalName,
                        last_fetched_at: lastFetchedAt,
                        updated_at: lastFetchedAt,
                    })
                    .onConflict('interval_name')
                    .merge({
                        last_fetched_at: lastFetchedAt,
                        updated_at: lastFetchedAt,
                    }),
            );
        } catch (error) {
            loggerService.error(`WorklistsIntervalRepository.insertOrUpdateInterval error: ${inspect(error)}`);
            throw error;
        }
    }

    /**
     * Retrieves a worklists interval row based on its interval name.
     *
     * @param intervalName - Interval identifier
     * @returns A promise resolving to the row object or null
     */
    async getByIntervalName(intervalName: string): Promise<any> {
        loggerService.info('WorklistsIntervalRepository.getByIntervalName called.');

        try {
            return await this.getFirst({
                interval_name: intervalName,
            });
        } catch (error) {
            loggerService.error(`WorklistsIntervalRepository.getByIntervalName error: ${inspect(error)}`);
            throw error;
        }
    }

    /**
     * Updates only the last_fetched_at field for the given interval.
     *
     * @param intervalName - Name of the interval
     * @param timestamp - ISO timestamp string
     */
    async updateLastFetchedAt(intervalName: string, timestamp: string): Promise<void> {
        loggerService.info('WorklistsIntervalRepository.updateLastFetchedAt called.');

        try {
            await this.update(
                { interval_name: intervalName },
                {
                    last_fetched_at: timestamp,
                    updated_at: timestamp,
                },
            );
        } catch (error) {
            loggerService.error(`WorklistsIntervalRepository.updateLastFetchedAt error: ${inspect(error)}`);
            throw error;
        }
    }
}

export default new WorklistsIntervalRepository();
