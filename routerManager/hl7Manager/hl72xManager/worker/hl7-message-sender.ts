import { HL7DirectSendPayload } from '../../../modelsManager';
import { loggerService } from '../../../utilities';
import { Client, Message } from 'node-hl7-client';

export function sendHL7MessageDirectly(payload: HL7DirectSendPayload): Promise<void> {
    return new Promise<void>((resolve, reject) => {
        const client = new Client({
            host: payload.ip,
        });

        let settled = false;
        let connection: any;

        const timeout = setTimeout(() => {
            if (!settled) {
                settled = true;
                connection?.destroy?.();
                reject(new Error(`HL7 ACK timeout for ${payload.ip}:${payload.port}`));
            }
        }, 10000); // 10 seconds timeout

        try {
            connection = client.createConnection({ port: payload.port }, (res) => {
                (async() => {
                    try {
                        const ack = res.getMessage();
                        const ackText = ack.toString();

                        loggerService.info(`HL7 ACK received: ${ackText}`);

                        if (!ackText.includes('|AA|')) {
                            throw new Error(`HL7 negative ACK from ${payload.ip}:${payload.port}. ACK: ${ackText}`);
                        }

                        if (!settled) {
                            settled = true;
                            clearTimeout(timeout);
                            connection?.destroy?.();
                            resolve();
                        }
                    } catch (err) {
                        if (!settled) {
                            settled = true;
                            clearTimeout(timeout);
                            connection?.destroy?.();
                            reject(err);
                        }
                    }
                })().catch(() => {});
            });

            const parsedMessage = new Message({ text: payload.message });

            connection.sendMessage(parsedMessage).catch((err: Error) => {
                if (!settled) {
                    settled = true;
                    clearTimeout(timeout);
                    reject(err);
                }
            });
        } catch (error) {
            if (!settled) {
                settled = true;
                clearTimeout(timeout);
                reject(error);
            }
        }
    });
}
