/**
 * @file  server.ts
 * @description HL7 TCP server using node-hl7-server
 * @author Quest-Global
 */

import { Server, InboundRequest } from 'node-hl7-server';
import HL7MessageQueue from './queue/hl7_message_queue';
import './worker/message_processor_worker';
import { getProcessorByVersion } from './utils/getProcessorByVersion';
import { CONSTANT, loggerService } from '../../utilities';
import { ENVIRONMENT } from '../../configurationManager';
import { inspect } from 'util';

export async function startHL7Server(): Promise<void> {
    try {
        const PORT: number = parseInt(ENVIRONMENT.HL7_PORT || CONSTANT.HL7.PORT, CONSTANT.STRING_BASE);

        const server = new Server();

        const inboundListener = server.createInbound(
            { port: PORT },
            async(req: InboundRequest, res: any) => {
                loggerService.info(`Message Recieved in HL7 server.`);
                const parsedMessage = req.getMessage();

                try {
                    const hl7Version: string = parsedMessage.get(CONSTANT.HL7.MESSAGE_HEADER.VERSION).toString();
                    const hl7processor = getProcessorByVersion(hl7Version);

                    if (!hl7processor.validateMessage(parsedMessage)) {
                        loggerService.info('Basic MSH validation failed. Please check required fields.');
                        await res.sendResponse(CONSTANT.HL7.ACK_STATUS.APPLICATION_ERROR);
                    } else {
                        HL7MessageQueue.enqueue({ message: parsedMessage, response_events: res });
                    }
                } catch (error: any) {
                    loggerService.error(`Internal processing failed: ${String(error.message).substring(0, 100)}...`);
                    await res.sendResponse('AE');
                }
            }
        );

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
            process.exit(CONSTANT.HL7.EXIT_CODE);
        });
        process.on('uncaughtException', (error) => {
            loggerService.error(`uncaughtException:: ${inspect(error)}`);
        });
        process.on('unhandledRejection', (reason) => {
            loggerService.error(`unhandledRejection: ${inspect(reason)}`);
        });
    } catch (error) {
        loggerService.error(`Fatal error: ${inspect(error)}`);
    }

}
