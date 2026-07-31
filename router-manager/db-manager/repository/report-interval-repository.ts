/**
 * @file  [report-interval-repository.ts]
 * @description DB operations for report_interval table
 */

import crypto from 'crypto';
import { loggerService } from '../../utilities';
import { inspect } from 'util';
import knex from '../knex';
import { RepositoryBase } from './repository-base';
import { runWithRetry } from '../utilities';

class ReportIntervalRepository extends RepositoryBase {
    constructor() {
        super(knex, 'report_interval');
    }

    /**
     * Inserts or updates a report interval entry.
     * If interval_name already exists, it updates the row instead of creating a duplicate.
     *
     * @param intervalName - Identifier for the interval
     * @param lastFetchedAt - ISO timestamp string
     */
    async insertOrUpdateInterval(intervalName: string, lastFetchedAt: string): Promise<void> {
        loggerService.info('ReportIntervalRepository.insertOrUpdateInterval called.');

        try {
            const id = crypto.randomUUID();
            const now = new Date().toISOString();
            await runWithRetry(() =>
                knex(this.tableName)
                    .insert({
                        id,
                        interval_name: intervalName,
                        last_fetched_at: lastFetchedAt,
                        updated_at: now,
                    })
                    .onConflict('interval_name')
                    .merge({
                        last_fetched_at: lastFetchedAt,
                        updated_at: now,
                    }),
            );
        } catch (error) {
            loggerService.error(`ReportIntervalRepository.insertOrUpdateInterval error: ${inspect(error)}`);
            throw error;
        }
    }

    /**
     * Retrieves a report interval row based on its interval name.
     *
     * @param intervalName - Interval identifier
     * @returns A promise resolving to the row object or null
     */
    async getByIntervalName(intervalName: string): Promise<any> {
        loggerService.info('ReportIntervalRepository.getByIntervalName called.');
        try {
            return this.getFirst({ interval_name: intervalName });
        } catch (error) {
            loggerService.error(`ReportIntervalRepository.getByIntervalName error: ${inspect(error)}`);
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
        loggerService.info('ReportIntervalRepository.updateLastFetchedAt called.');

        try {
            await this.update(
                { interval_name: intervalName },
                {
                    last_fetched_at: timestamp,
                    updated_at: new Date().toISOString(),
                },
            );
        } catch (error) {
            loggerService.error(`ReportIntervalRepository.updateLastFetchedAt error: ${inspect(error)}`);
            throw error;
        }
    }
}

export default new ReportIntervalRepository();
