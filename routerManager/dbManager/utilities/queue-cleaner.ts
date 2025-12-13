/**
 * @file  [queue-cleaner.ts]
 * @description Delete processed messages older than retention period.
 * @author Quest-Global
 */

import { ENVIRONMENT } from "../../configurationManager";
import { loggerService } from "../../utilities";
import { getDb } from "../dbInfra/connection";

export async function cleanupQueueMessages() {
    loggerService.info(`Starting cleanup of old messages in queue`);
    const retentionDays = ENVIRONMENT.QUEUE_RETENTION_DAYS;

    const db = await getDb();
    await db.run(
        `
        DELETE FROM tb_message_queue 
        WHERE created_at < datetime('now', ?)
    `,
        [`-${retentionDays} days`],
    );
}