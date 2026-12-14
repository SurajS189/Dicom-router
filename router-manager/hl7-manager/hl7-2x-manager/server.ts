/**
 * @file  server.ts
 * @description HL7 TCP server using node-hl7-server
 * @author Quest-Global
 */

import { Server, InboundRequest } from 'node-hl7-server';
import { getProcessorByVersion } from './utils/processor-by-version';
import { CONSTANT, loggerService } from '../../utilities';
import { ENVIRONMENT } from '../../configuration-manager';
import { inspect } from 'util';
import HL7MessageQueue from './worker/hl7-message-queue';
import { isConfiguredHl7Sender } from './utils/hl7-sender.util';

function isSenderAllowed(parsedMessage: any): boolean {
    const sendingApp = parsedMessage.get(CONSTANT.HL7.MESSAGE_HEADER.SENDING_APP)?.toString() ?? '';
    const sendingFacility = parsedMessage.get(CONSTANT.HL7.MESSAGE_HEADER.SENDING_FACILITY)?.toString() ?? '';
    return isConfiguredHl7Sender(ENVIRONMENT.CONFIGURATION_SERVICE?.SOURCES ?? [], sendingApp, sendingFacility);
}

export async function startHL7Server(): Promise<void> {
    try {
        const PORT: number = ENVIRONMENT.HL7_PORT ?? CONSTANT.HL7.PORT;

        const bindAddress = ENVIRONMENT.HL7_BIND_ADDRESS;
        const server = new Server(bindAddress ? { bindAddress } : {});

        const inboundListener = server.createInbound({ port: PORT }, async(req: InboundRequest, res: any) => {
            loggerService.info(`Message Recieved in HL7 server.`);
            const parsedMessage = req.getMessage();

            try {
                const hl7Version: string = parsedMessage.get(CONSTANT.HL7.MESSAGE_HEADER.VERSION).toString();
                const hl7processor = getProcessorByVersion(hl7Version);

                if (!hl7processor.validateMessage(parsedMessage)) {
                    loggerService.info('Basic MSH validation failed. Please check required fields.');
                    await res.sendResponse(CONSTANT.HL7.ACK_STATUS.APPLICATION_ERROR);
                } else if (!isSenderAllowed(parsedMessage)) {
                    // R-06: refuse before ACK and before queueing; unknown senders never reach tb_message_queue.
                    loggerService.warn(`HL7 message rejected: no HL7 source configured for ${parsedMessage.get(CONSTANT.HL7.MESSAGE_HEADER.SENDING_APP)?.toString()}/${parsedMessage.get(CONSTANT.HL7.MESSAGE_HEADER.SENDING_FACILITY)?.toString()}`);
                    await res.sendResponse(CONSTANT.HL7.ACK_STATUS.APPLICATION_REJECT);
                } else {
                    await HL7MessageQueue.enqueue(parsedMessage.toString());
                    await res.sendResponse(CONSTANT.HL7.ACK_STATUS.APPLICATION_ACCEPT);
                }
            } catch (error: any) {
                loggerService.error(`Internal processing failed: ${String(error.message).substring(0, 100)}...`);
                await res.sendResponse('AE');
            }
        });

        const listening = new Promise<void>((resolve, reject) => {
            inboundListener.once('listen', () => resolve());
            inboundListener.once('error', (error: Error) => reject(new Error(`HL7 listener cannot bind ${bindAddress ?? 'all interfaces'}:${PORT}: ${error.message}`)));
        });

        inboundListener.on('listen', () => {
            loggerService.info(`HL7 Router Server listening on port ${PORT}`);
        });

        server.on(CONSTANT.HL7.SERVER_EVENTS.ERROR, (error: Error) => {
            loggerService.error(`HL7 Server error: ${inspect(error)}`);
        });

        server.on(CONSTANT.HL7.SERVER_EVENTS.CLOSE, () => {
            loggerService.info('HL7 Server closed');
        });

        process.on('SIGINT', async() => {
            loggerService.info('SIGINT received, closing HL7 server...');
            await inboundListener.close();
            await HL7MessageQueue.drainAndShutdown();
            process.exit(CONSTANT.HL7.EXIT_CODE);
        });
        process.on('uncaughtException', (error) => {
            loggerService.error(`uncaughtException:: ${inspect(error)}`);
        });
        process.on('unhandledRejection', (reason) => {
            loggerService.error(`unhandledRejection: ${inspect(reason)}`);
        });
        await listening;
    } catch (error) {
        loggerService.error(`Fatal error: ${inspect(error)}`);
        throw error;
    }
}
