import { cleanupQueueMessages } from "../../../dbManager/utilities";
import { TrasherModel } from "../../../modelsManager";

export const QueueTrasherJob: TrasherModel = {
    name: "message_queue_cleanup",
    schedule: 24 * 60 * 60 * 1000, // run every 24 hours

    async run() {
        await cleanupQueueMessages();
    }
};
