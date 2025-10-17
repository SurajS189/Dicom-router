/**
 * @file hl7_message_queue.ts
 * @description HL7 MessageQueue using shared GenericQueue implementation.
 * @author ...
 */

import { MessageQueueItem } from '../../../modelsManager';
import { GenericQueue } from '../../../utilities';

class HL7MessageQueue extends GenericQueue<MessageQueueItem> {
    constructor() {
        super('HL7-Message-Queue');
    }
}

export default new HL7MessageQueue();
