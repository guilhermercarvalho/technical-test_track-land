import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import { IdempotencyService } from './idempotency.service';

/** Limpeza periódica da tabela de idempotência (retenção configurável). */
@Injectable()
export class IdempotencyCleanupJob {
  private readonly logger = new Logger(IdempotencyCleanupJob.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly idempotency: IdempotencyService,
    private readonly config: ConfigService,
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async handle(): Promise<void> {
    const days = Number(this.config.get('IDEMPOTENCY_RETENTION_DAYS', 7));
    try {
      await this.idempotency.cleanup(this.dataSource.manager, days);
    } catch (error) {
      this.logger.error(
        `Falha na limpeza de idempotência: ${(error as Error)?.message ?? error}`,
      );
    }
  }
}
