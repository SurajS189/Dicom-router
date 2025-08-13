/**
 * @file  graylog-transport-options.model.ts
 * @description Custom Graylog options to send to Graylog server.
 * @author Quest-Global  
 */

import type Transport from 'winston-transport';

export type GraylogTransportOptions = Transport.TransportStreamOptions & {
  host: string;
  port: number;
  staticMeta?: Record<string, any>;
};
