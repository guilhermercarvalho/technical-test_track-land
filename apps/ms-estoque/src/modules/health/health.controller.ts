import { Controller, Get } from '@nestjs/common';
import { HealthCheck, HealthCheckService, TypeOrmHealthIndicator } from '@nestjs/terminus';
import { RabbitmqHealthIndicator } from './indicators/rabbitmq.health';

@Controller('health')
export class HealthController {
  constructor(
    private health: HealthCheckService,
    private db: TypeOrmHealthIndicator,
    private rabbitmq: RabbitmqHealthIndicator,
  ) {}

  @Get('live')
  @HealthCheck()
  liveness() {
    // Liveness apenas verifica se o processo está vivo
    return this.health.check([]);
  }

  @Get('ready')
  @HealthCheck()
  readiness() {
    // Readiness verifica banco de dados e RabbitMQ
    return this.health.check([
      () => this.db.pingCheck('database', { timeout: 1500 }),
      () => this.rabbitmq.isHealthy('rabbitmq'),
    ]);
  }
}
