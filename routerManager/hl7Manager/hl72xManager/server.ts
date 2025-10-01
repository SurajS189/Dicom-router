/**
 * @file  server.ts
 * @description HL7 TCP server using node-hl7-server
 * @author Quest-Global
 */

import { Server, InboundRequest } from 'node-hl7-server';
import HL7MessageQueue from './queue/hl7_message_queue';
import './worker/message_processor_worker';
import { getProcessorByVersion } from './utils/getProcessorByVersion';
import { CONSTANT } from '../../utilities';
import { ENVIRONMENT } from '../../configurationManager';

export async function startHL7Server(): Promise<void> {
    try {
        const PORT: number = parseInt(ENVIRONMENT.HL7_PORT || CONSTANT.HL7.PORT, CONSTANT.STRING_BASE);

        const server = new Server();

        const inboundListener = server.createInbound(
            { port: PORT },
            async(req: InboundRequest, res: any) => {
                console.log(`Message Recieved in HL7 server.`);
                const parsedMessage = req.getMessage();

                try {
                    const hl7Version: string = parsedMessage.get(CONSTANT.HL7.MESSAGE_HEADER.VERSION).toString();
                    const hl7processor = getProcessorByVersion(hl7Version);

                    if (!hl7processor.validateMessage(parsedMessage)) {
                        console.log('Basic MSH validation failed. Please check required fields.');
                        await res.sendResponse(CONSTANT.HL7.ACK_STATUS.APPLICATION_ERROR);
                    } else {
                        HL7MessageQueue.enqueue({ message: parsedMessage, response_events: res });
                    }
                } catch (error: any) {
                    console.log(`Internal processing failed: ${String(error.message).substring(0, 100)}...`);
                    await res.sendResponse('AE');
                }
            }
        );

        inboundListener.on('listen', () => {
            console.log(`HL7 Router Server listening on port ${PORT}`);
        });

        server.on(CONSTANT.HL7.SERVER_EVENTS.ERROR, (err: Error) => {
            console.error('HL7 Server error:', err);
        });

        server.on(CONSTANT.HL7.SERVER_EVENTS.CLOSE, () => {
            console.log('HL7 Server closed');
        });

        process.on('SIGINT', async() => {
            console.log('SIGINT received, closing HL7 server...');
            await inboundListener.close();
            process.exit(CONSTANT.HL7.EXIT_CODE);
        });
        process.on('uncaughtException', (err) => {
            console.error('uncaughtException:', err);
        });
        process.on('unhandledRejection', (reason) => {
            console.error('unhandledRejection:', reason);
        });
    } catch (err) {
        console.log('Fatal error:', err);
    }

}
