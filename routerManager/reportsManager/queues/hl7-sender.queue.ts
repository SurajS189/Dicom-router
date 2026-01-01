// file: retrive-report.queue.ts
import { WorklistClient } from '../../apiManager';
import { PersistentQueue } from '../../dbManager/utilities';
import { HL7SenderQueuePayload, WorklistModel } from '../../modelsManager';
import { CONSTANT, loggerService } from '../../utilities';
import { Client, Message } from 'node-hl7-client';

export class Hl7SenderQueue extends PersistentQueue<HL7SenderQueuePayload> {
    constructor() {
        super('HL7-Sender-Queue');
    }

    // This gets called automatically for each queued item
    async handle(payload: HL7SenderQueuePayload) {
        try {
            const client = new Client({
                host: payload.ip,
            });

            const connection = client.createConnection(
                {
                    port: payload.port,
                },
                async(res) => {
                    // ACK received
                    const ack = res.getMessage();
                    const ackText = ack.toString();
                    if (ackText.includes('|AA|')) {
                        const worklistUpdatePayload: WorklistModel = {
                            transferStatus: CONSTANT.REPORTS.TRANSFER_STATUS.TRANSFERED,
                        };
                        if (payload?.id) {
                            await WorklistClient.updateWorklistById(payload.id, worklistUpdatePayload);
                        }
                    }
                    loggerService.info(`HL7 ACK received: ${ack.toString()}`);
                },
            );

            const parsedMessage = new Message({ text: payload.message });
            await connection.sendMessage(parsedMessage);

            loggerService.info(`HL7 message sent to ${payload.ip}:${payload.port}`);
        } catch (error) {
            loggerService.error(`Error processing hl7 message. Error: ${(error as Error).message}`);
            throw error; // VERY IMPORTANT — lets parent increment retry
        }
    }
}

export const hl7SenderQueue = new Hl7SenderQueue();
