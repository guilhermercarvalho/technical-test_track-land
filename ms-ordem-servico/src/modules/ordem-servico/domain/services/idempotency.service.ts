import { IdempotencyRecord } from '@infrastructure/persistence/idempotency-record.entity';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { QueryFailedError, Repository } from 'typeorm';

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
    try {
      await this.idempotencyRepo.insert({
        id: randomUUID(),
        eventType,
        aggregateId,
      });
    } catch (error) {
      if (error instanceof QueryFailedError && error.driverError?.code === '23505') {
        return;
      }
      throw error;
    }
  }
}
