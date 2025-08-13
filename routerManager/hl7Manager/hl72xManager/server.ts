/**
 * @file  server.ts
 * @description HL7 TCP server using node-hl7-server
 * @author Quest-Global  
 */

import { Server, InboundRequest } from 'node-hl7-server';
import messageQueue from './queue/message_queue';
import './worker/message_processor_worker';
import { getProcessorByVersion } from './utils/getProcessorByVersion';
import { CONSTANT, loggerService } from '../../utilities';
import { ENVIRONMENT } from '../../configurationManager';
import { fileURLToPath } from 'url';
const __filename = fileURLToPath(import.meta.url);
const logger = loggerService.createLogger(__filename);

export async function startHL7Server(): Promise<void> {
    try {
        const PORT: number = parseInt(ENVIRONMENT.HL7_PORT || CONSTANT.HL7.PORT, CONSTANT.STRING_BASE);

        const server = new Server();

        const inboundListener = server.createInbound(
            { port: PORT },
            async (req: InboundRequest, res: any) => {
                logger.info(`Message Recieved in HL7 server.`);
                const parsedMessage = req.getMessage();

                try {
                    const hl7Version: string = parsedMessage.get(CONSTANT.HL7.MESSAGE_HEADER.VERSION).toString();
                    const hl7processor = getProcessorByVersion(hl7Version);

                    if (!hl7processor.validateMessage(parsedMessage)) {
                        logger.info('Basic MSH validation failed. Please check required fields.');
                        await res.sendResponse(CONSTANT.HL7.ACK_STATUS.APPLICATION_ERROR);
                    } else {
                        messageQueue.enqueue({ message: parsedMessage, response_events: res });
                        logger.info('Message enqueued for prossesing.');
                    }
                } catch (error: any) {
                    logger.info(`Internal processing failed: ${String(error.message).substring(0, 100)}...`);
                    await res.sendResponse("AE");
                }
            }
        );

        inboundListener.on('listen', () => {
            logger.info(`HL7 Router Server listening on port ${PORT}`);
        });

        server.on(CONSTANT.HL7.SERVER_EVENTS.ERROR, (err: Error) => {
            logger.error('HL7 Server error:', err);
        });

        server.on(CONSTANT.HL7.SERVER_EVENTS.CLOSE, () => {
            logger.info('HL7 Server closed');
        });

        process.on('SIGINT', async () => {
            logger.info('SIGINT received, closing HL7 server...');
            await inboundListener.close();
            process.exit(CONSTANT.HL7.EXIT_CODE);
        });
    } catch (err) {
        logger.info('Fatal error:', err);
    }

}
