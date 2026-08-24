import { IdempotencyRecord } from '@trackland/shared/messaging/idempotency/idempotency-record.entity';
import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, Repository } from 'typeorm';

@Injectable()
export class CleanIdempotencyJob {
  private readonly logger = new Logger(CleanIdempotencyJob.name);

  constructor(
    @InjectRepository(IdempotencyRecord)
    private readonly idempotencyRepo: Repository<IdempotencyRecord>,
  ) { }

  @Cron('0 2 * * *') // executa diariamente às 2h
  async cleanOldRecords() {
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    const deleted = await this.idempotencyRepo.delete({
      processedAt: LessThan(sevenDaysAgo),
    });

    this.logger.log(`Removidos ${deleted.affected} registros de idempotência mais antigos que 7 dias`);
  }
}
