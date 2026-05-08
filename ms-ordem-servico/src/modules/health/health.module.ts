import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TerminusModule } from '@nestjs/terminus';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PrometheusModule } from '@willsoto/nestjs-prometheus';
import { OutboxMessage } from '../ordem-servico/infrastructure/persistence/outbox-message.entity';
import { HealthController } from './health.controller';
import { RabbitmqHealthIndicator } from './indicators/rabbitmq.health';
import { DlqMetricsService } from './metrics/dlq-metrics.service';

@Module({
  imports: [
    TerminusModule,
    TypeOrmModule.forFeature([OutboxMessage]),
    ConfigModule,
    PrometheusModule.register({
      defaultMetrics: {
        enabled: true,
      },
    }),
  ],
  controllers: [HealthController],
  providers: [
    RabbitmqHealthIndicator,
    DlqMetricsService,
  ],
})
export class HealthModule { }
