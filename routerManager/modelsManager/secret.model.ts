/**
 * @file  [secret.model.ts]
 * @description Defines the Secret type representing database credentials.
 * @author Quest-Global  
 */

export type Secret = {
    username?: string;
    password?: string;
    host?: string;
    dbname?: string;
}
