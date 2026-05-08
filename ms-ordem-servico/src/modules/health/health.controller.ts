import { OutboxMessage, OutboxStatus } from '@infrastructure/persistence/outbox-message.entity';
import { Controller, Get } from '@nestjs/common';
import {
  HealthCheck,
  HealthCheckService,
  TypeOrmHealthIndicator,
} from '@nestjs/terminus';
import { InjectEntityManager } from '@nestjs/typeorm';
import { EntityManager } from 'typeorm';
import { RabbitmqHealthIndicator } from './indicators/rabbitmq.health';

@Controller('health')
export class HealthController {
  constructor(
    private health: HealthCheckService,
    private db: TypeOrmHealthIndicator,
    private rabbitmq: RabbitmqHealthIndicator,
    @InjectEntityManager()
    private entityManager: EntityManager
  ) { }

  @Get('live')
  @HealthCheck()
  checkLiveness() {
    // Liveness não depende de serviços externos
    return { status: 'ok' };
  }

  @Get('ready')
  @HealthCheck()
  checkReadiness() {
    return this.health.check([
      () => this.db.pingCheck('database', { timeout: 3000 }),
      () => this.rabbitmq.isHealthy('rabbitmq'),
    ]);
  }

  @Get('dlq-stats')
  async getDlqStats() {
    const pendingCount = await this.entityManager.count(OutboxMessage, {
      where: { status: OutboxStatus.PENDING }
    });
    const failedCount = await this.entityManager.count(OutboxMessage, {
      where: { status: OutboxStatus.FAILED }
    });
    return { pendingOutbox: pendingCount, failedOutbox: failedCount };
  }
}
