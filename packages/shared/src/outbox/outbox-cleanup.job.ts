import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { DataSource, LessThan } from 'typeorm';
import { OutboxMessage, OutboxStatus } from './outbox.entity';

/** Retenção de mensagens já publicadas/falhas para evitar crescimento infinito. */
@Injectable()
export class OutboxCleanupJob {
  private readonly logger = new Logger(OutboxCleanupJob.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly config: ConfigService,
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_4AM)
  async handle(): Promise<void> {
    const days = Number(this.config.get('OUTBOX_RETENTION_DAYS', 7));
    const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    try {
      const repo = this.dataSource.getRepository(OutboxMessage);
      const published = await repo.delete({
        status: OutboxStatus.PUBLISHED,
        publishedAt: LessThan(cutoff),
      });
      const failed = await repo.delete({
        status: OutboxStatus.FAILED,
        createdAt: LessThan(cutoff),
      });
      const total = (published.affected ?? 0) + (failed.affected ?? 0);
      if (total > 0) {
        this.logger.log(`Outbox: ${total} mensagem(ns) antiga(s) removida(s)`);
      }
    } catch (error) {
      this.logger.error(
        `Falha na limpeza do outbox: ${(error as Error)?.message ?? error}`,
      );
    }
  }
}
