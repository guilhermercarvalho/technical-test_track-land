import { OutboxMessage } from '@trackland/shared/messaging/outbox/outbox-message.entity';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TerminusModule } from '@nestjs/terminus';
import { TypeOrmModule } from '@nestjs/typeorm';
import { HealthController } from './health.controller';
import { RabbitmqHealthIndicator } from './indicators/rabbitmq.health';
import { RedisHealthIndicator } from './indicators/redis.health';
import { DlqMetricsService } from './metrics/dlq-metrics.service';
import { OTelHealthIndicator } from './indicators/otel.health';

@Module({
  imports: [
    TerminusModule,
    TypeOrmModule.forFeature([OutboxMessage]),
    ConfigModule,
  ],
  controllers: [HealthController],
  providers: [
    RabbitmqHealthIndicator,
    RedisHealthIndicator,
    OTelHealthIndicator,
    DlqMetricsService,
  ],
})
export class HealthModule { }
