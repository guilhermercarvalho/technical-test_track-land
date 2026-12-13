import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { HttpIdempotencyService } from './http-idempotency.service';

@Injectable()
export class HttpIdempotencyCleanupJob {
  private readonly logger = new Logger(HttpIdempotencyCleanupJob.name);

  constructor(private readonly idempotency: HttpIdempotencyService) {}

  @Cron(CronExpression.EVERY_DAY_AT_4AM)
  async handle(): Promise<void> {
    try {
      const removed = await this.idempotency.cleanup();
      if (removed > 0) {
        this.logger.log(
          `Idempotência HTTP: ${removed} registro(s) expirados removidos`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Falha na limpeza da idempotência HTTP: ${(error as Error)?.message ?? error}`,
      );
    }
  }
}
