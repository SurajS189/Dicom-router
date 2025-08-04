/**
 * @file  [message-queue.model.ts]
 * @description Basic model for message queue item.
 * @author Quest-Global  
 */

import { Message } from "node-hl7-client";

export type MessageQueueItem = {
    message?: Message
    response_events?: any
}