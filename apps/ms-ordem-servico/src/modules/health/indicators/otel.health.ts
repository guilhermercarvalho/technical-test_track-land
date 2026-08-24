import { Injectable } from '@nestjs/common';
import { HealthIndicator, HealthIndicatorResult } from '@nestjs/terminus';
import * as net from 'net';

@Injectable()
export class OTelHealthIndicator extends HealthIndicator {
  async isHealthy(key: string): Promise<HealthIndicatorResult> {
    const host = process.env.OTEL_EXPORTER_OTLP_ENDPOINT?.replace('http://', '').split(':')[0] || 'otel-collector';
    const port = Number(process.env.OTEL_EXPORTER_OTLP_ENDPOINT?.split(':')[2]) || 4317;
    return new Promise((resolve) => {
      const socket = net.createConnection(port, host, () => {
        socket.destroy();
        resolve(this.getStatus(key, true));
      });
      socket.on('error', (err) => {
        resolve(this.getStatus(key, false, { message: err.message }));
      });
      socket.setTimeout(3000, () => {
        socket.destroy();
        resolve(this.getStatus(key, false, { message: 'Timeout' }));
      });
    });
  }
}
