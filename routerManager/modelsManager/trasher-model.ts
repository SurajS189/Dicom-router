/**
 * @file  [trasher.model.ts]
 * @description The type for trasher data.
 * @author Quest-Global
 */

export interface TrasherModel {
    name: string;
    schedule: string;   // expression for cron schedule
    run: () => Promise<void>;
}
