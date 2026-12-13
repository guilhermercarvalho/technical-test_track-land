import {
  Inject,
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AmqpConnection } from '@golevelup/nestjs-rabbitmq';
import { DataSource } from 'typeorm';

export interface HealthOptions {
  serviceName: string;
}

export const HEALTH_OPTIONS = Symbol('HEALTH_OPTIONS');

export interface HealthChecks {
  database: boolean;
  rabbitmq: boolean;
}

@Injectable()
export class HealthService {
  private readonly startedAt = Date.now();

  constructor(
    @Inject(HEALTH_OPTIONS) private readonly options: HealthOptions,
    @Optional() private readonly dataSource?: DataSource,
    @Optional() private readonly amqp?: AmqpConnection,
  ) {}

  liveness() {
    return {
      status: 'ok',
      service: this.options.serviceName,
      uptimeSeconds: Math.round((Date.now() - this.startedAt) / 1000),
      timestamp: new Date().toISOString(),
    };
  }

  async readiness() {
    const checks: Partial<HealthChecks> = {};

    if (this.dataSource) {
      try {
        await this.dataSource.query('SELECT 1');
        checks.database = true;
      } catch {
        checks.database = false;
      }
    }

    if (this.amqp) {
      checks.rabbitmq = Boolean(this.amqp.connected);
    }

    const failed = Object.entries(checks)
      .filter(([, ok]) => !ok)
      .map(([name]) => name);

    if (failed.length > 0) {
      throw new ServiceUnavailableException({
        status: 'error',
        service: this.options.serviceName,
        checks,
        failed,
      });
    }

    return {
      status: 'ok',
      service: this.options.serviceName,
      checks,
      timestamp: new Date().toISOString(),
    };
  }
}
