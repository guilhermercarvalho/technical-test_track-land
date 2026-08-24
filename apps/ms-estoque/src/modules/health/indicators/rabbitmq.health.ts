import { AmqpConnection } from '@golevelup/nestjs-rabbitmq';
import { Injectable } from '@nestjs/common';
import { HealthIndicator, HealthIndicatorResult } from '@nestjs/terminus';

@Injectable()
export class RabbitmqHealthIndicator extends HealthIndicator {
  constructor(private readonly amqpConnection: AmqpConnection) {
    super();
  }

  async isHealthy(key: string = 'rabbitmq'): Promise<HealthIndicatorResult> {
    const isConnected = this.amqpConnection.connected;
    return this.getStatus(key, isConnected, { connected: isConnected });
  }
}
