/**
 * @file  server.js
 * @description HL7 TCP server using node-hl7-server
 * @author Quest-Global  
 */

import { Server } from 'node-hl7-server';
import messageQueue from './queue/message_queue.js';
import BaseHL7Processor from './processor/base_processor.js';
import './worker/message_processor_worker.js';
import '../../../env.js';


export async function startHL7Server() {
    const PORT = parseInt(process.env.HL7_PORT, 10) || 2575;

    const baseProcessorUtility = new BaseHL7Processor();

    const server = new Server();

    const inboundListener = server.createInbound({ port: PORT }, async (req, res) => {
        const parsedMessage = req.getMessage();

        let ackStatus = 'AE';
        let ackText = 'Processing error during initial handling.';
        const messageControlId = parsedMessage.get('MSH.10') || 'UNKNOWN_MSH10';

        try {
            const messageType = parsedMessage.get('MSH.9.1');
            const triggerEvent = parsedMessage.get('MSH.9.2');
            const patientID = parsedMessage.get('PID.3.1');

            if (!baseProcessorUtility.validateMessage(parsedMessage)) {
                ackStatus = 'AE';
                ackText = 'Basic MSH validation failed. Please check required fields.';
                await res.sendResponse("AE", messageControlId, ackText);
            } else {
                messageQueue.enqueue(parsedMessage);
                ackStatus = 'AA';
                ackText = 'Message received and enqueued for processing.';
                await res.sendResponse("AA", messageControlId, ackText);
            }

        } catch (error) {
            ackStatus = 'AE';
            ackText = `Internal processing failed: ${String(error.message).substring(0, 100)}...`;
            await res.sendResponse("AE", messageControlId, ackText);
        }
    });

    inboundListener.on('listen', () => {
    });

    server.on('error', (err) => {
    });

    server.on('close', () => {
    });

    process.on('SIGINT', async () => {
        await inboundListener.close();
        process.exit(0);
    });
}