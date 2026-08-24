import { OutboxMessage, OutboxStatus } from '@trackland/shared/messaging/outbox/outbox-message.entity';
import { Injectable, OnModuleInit } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectEntityManager } from '@nestjs/typeorm';
import { Gauge, register } from 'prom-client';
import { EntityManager } from 'typeorm';

@Injectable()
export class DlqMetricsService implements OnModuleInit {
  private dlqGauge!: Gauge<string>;

  constructor(
    @InjectEntityManager()
    private readonly entityManager: EntityManager,
  ) { }

  onModuleInit() {
    this.dlqGauge = register.getSingleMetric('dlq_terminal_messages_total') as Gauge<string>;

    if (!this.dlqGauge) {
      this.dlqGauge = new Gauge({
        name: 'dlq_terminal_messages_total',
        help: 'Total de mensagens na DLQ terminal (Outbox com status failed)',
        registers: [register],
      });
    }
  }

  @Cron('*/30 * * * * *')
  async updateDlqMetrics() {
    const failedCount = await this.entityManager.count(OutboxMessage, {
      where: { status: OutboxStatus.FAILED },
    });
    this.dlqGauge.set(failedCount);
  }
}
