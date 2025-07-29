/**
 * @file  [sender-config.model.ts]
 * @description Defines the sender configuration.
 * @author Quest-Global  
 */

export type SenderConfig = {
    sendingApplication: string;
    sendingFacility: string;
    IP: string;
    Port: number;
}