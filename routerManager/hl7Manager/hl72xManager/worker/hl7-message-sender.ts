/**
 * @file hl7-message-sender.ts
 * @description HL7 MessageSender to send HL7 messages directly to specified IP and port.
 * @author Quest-Global
 */

import { ENVIRONMENT } from '../../../configuration-manager';
import { HL7DirectSendPayload } from '../../../models-manager';
import { CONSTANT, loggerService } from '../../../utilities';
import { Client, Message } from 'node-hl7-client';

export function sendHL7MessageDirectly(payload: HL7DirectSendPayload): Promise<void> {
    return new Promise<void>((resolve, reject) => {
        const client = new Client({
            host: payload.IP,
        });

        let settled = false;
        let connection: any;

        const timeout = setTimeout(() => {
            if (!settled) {
                settled = true;
                connection?.destroy?.();
                reject(new Error(`HL7 ACK timeout for ${payload.IP}:${payload.PORT}`));
            }
        }, ENVIRONMENT.HL7_SENDING_TIMEOUT_MS);

        try {
            connection = client.createConnection({ port: payload.PORT }, (res) => {
                (async() => {
                    try {
                        const ack = res.getMessage();
                        const ackText = ack.toString();
                        loggerService.info(`HL7 ACK received: ${ackText}`);
                        const ackCode = ack.get(CONSTANT.HL7.V2_6.ACKNOWLEDGMENT.MSA_1)?.toString()?.trim();
                        if (!ackCode) {
                            throw new Error(`Invalid HL7 ACK: Missing acknowledgment code. ACK: ${ackText}`);
                        }

                        if (ackCode !== 'AA') {
                            throw new Error(`HL7 negative ACK from ${payload.IP}:${payload.PORT}. ACK: ${ackText}`);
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

            const parsedMessage = new Message({ text: payload.MESSAGE });

            connection.sendMessage(parsedMessage).catch((err: Error) => {
                if (!settled) {
                    settled = true;
                    clearTimeout(timeout);
                    connection?.destroy?.();
                    reject(err);
                }
            });
        } catch (error) {
            if (!settled) {
                settled = true;
                clearTimeout(timeout);
                connection?.destroy?.();
                reject(error);
            }
        }
    });
}
