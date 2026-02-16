/**
 * @file  [worklists-interval-repository.ts]
 * @description DB operations for worklists_interval table
 */

import { getDb } from '../dbInfra/connection';
import { runWithRetry } from '../utilities/run-with-retry';
import crypto from 'crypto';
import { loggerService } from '../../utilities';
import { inspect } from 'util';

class WorklistsIntervalRepository {
    /**
   * Inserts or creates a worklists interval entry.
   * If interval_name already exists, it will NOT create a duplicate.
   *
   * @param intervalName - Identifier for the interval
   * @param lastFetchedAt - ISO timestamp string
   */
    async insertOrUpdateInterval(intervalName: string, lastFetchedAt: string): Promise<void> {
        loggerService.info('WorklistsIntervalRepository.insertOrUpdateInterval called.');
        try {
            await runWithRetry(async() => {
                const db = await getDb();

                const id = crypto.randomUUID();

                const stmt = await db.prepare(`
          INSERT INTO worklists_interval (
            id, interval_name, last_fetched_at
          ) VALUES (?, ?, ?)
          ON CONFLICT(interval_name) DO UPDATE SET
            last_fetched_at = excluded.last_fetched_at,
            updated_at = excluded.last_fetched_at
        `);

                await stmt.run(id, intervalName, lastFetchedAt);
                await stmt.finalize();

                await db.exec('PRAGMA wal_checkpoint(FULL);');

                return id;
            });
        } catch (error) {
            loggerService.error(
                `WorklistsIntervalRepository: insertOrUpdateInterval error: ${inspect(error)}`
            );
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
            return await runWithRetry(async() => {
                const db = await getDb();

                const row = await db.get(
                    `SELECT * FROM worklists_interval WHERE interval_name = ?`,
                    [intervalName]
                );

                return row || null;
            });
        } catch (error) {
            loggerService.error(
                `WorklistsIntervalRepository: getByIntervalName error: ${inspect(error)}`
            );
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
            await runWithRetry(async() => {
                const db = await getDb();

                const stmt = await db.prepare(`
          UPDATE worklists_interval
          SET last_fetched_at = ?, updated_at = ?
          WHERE interval_name = ?
        `);

                await stmt.run(timestamp, timestamp, intervalName);
                await stmt.finalize();

                await db.exec('PRAGMA wal_checkpoint(FULL);');
            });
        } catch (error) {
            loggerService.error(
                `WorklistsIntervalRepository: updateLastFetchedAt error: ${inspect(error)}`
            );
            throw error;
        }
    }
}

export default new WorklistsIntervalRepository();
