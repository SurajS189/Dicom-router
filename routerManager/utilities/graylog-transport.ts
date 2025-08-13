/**
 * @file  graylog-transport.ts
 * @description Custom GrayLog class to send logs to configured Graylog.
 * @author Quest-Global  
 */

import Transport from 'winston-transport';
import dgram from 'dgram';
import { GraylogTransportOptions } from '../modelsManager/graylog-transport-options.model';

export default class GraylogTransport extends Transport {
  private host: string;
  private port: number;
  private staticMeta: Record<string, any>;
  private client: dgram.Socket;

  constructor(opts: GraylogTransportOptions) {
    super(opts);

    this.host = opts.host;
    this.port = opts.port;
    this.staticMeta = opts.staticMeta || {};
    this.client = dgram.createSocket('udp4');
  }

  log(info: any, callback: () => void): void {
    setImmediate(() => this.emit('logged', info));

    const message = {
      version: '1.1',
      host: this.staticMeta.applicationName || 'app',
      short_message: info.message,
      timestamp: new Date(info.timestamp || Date.now()).getTime() / 1000,
      level: this.mapLevel(info.level),
      ...this.staticMeta,
    };

    const messageBuffer = Buffer.from(JSON.stringify(message));
    this.client.send(messageBuffer, 0, messageBuffer.length, this.port, this.host, (err) => {
      if (err) console.error('Graylog transport error:', err);
    });

    callback();
  }

  private mapLevel(level: string): number {
    const levels: Record<string, number> = {
      error: 3,
      warn: 4,
      info: 6,
      debug: 7,
    };
    return levels[level.toLowerCase()] || 6;
  }
}
