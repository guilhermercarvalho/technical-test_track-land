import { IdempotencyRecord } from '@infrastructure/persistence/idempotency-record.entity';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { Repository } from 'typeorm';

@Injectable()
export class IdempotencyService {
  constructor(
    @InjectRepository(IdempotencyRecord)
    private readonly idempotencyRepo: Repository<IdempotencyRecord>,
  ) { }

  async isDuplicate(eventType: string, aggregateId: string): Promise<boolean> {
    const record = await this.idempotencyRepo.findOne({
      where: { eventType, aggregateId },
    });
    return !!record;
  }

  async markAsProcessed(eventType: string, aggregateId: string): Promise<void> {
    const record = this.idempotencyRepo.create({
      id: randomUUID(),
      eventType,
      aggregateId,
    });
    await this.idempotencyRepo.save(record);
  }
}
