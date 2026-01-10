/**
 * @file  [trasher.model.ts]
 * @description The type for trasher data.
 * @author Quest-Global
 */

export interface TrasherModel {
    name: string;
    schedule: number;   // run every X ms
    run: () => Promise<void>;
}
