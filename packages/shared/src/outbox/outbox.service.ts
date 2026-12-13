import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';
import { currentCorrelationId } from '../correlation/context';
import { OutboxMessage, OutboxStatus } from './outbox.entity';

export interface EnqueueOutboxInput<T extends Record<string, unknown>> {
  routingKey: string;
  payload: T;
  aggregateId?: string;
  correlationId?: string;
  eventId?: string;
  occurredAt?: Date;
}

@Injectable()
export class OutboxService {
  constructor(
    @InjectRepository(OutboxMessage)
    private readonly repo: Repository<OutboxMessage>,
  ) {}

  /**
   * Enfileira a mensagem no EntityManager/transação atual.
   * Não publica nada: o `OutboxPublisherJob` fará o publish.
   */
  enqueue<T extends Record<string, unknown>>(
    manager: EntityManager,
    input: EnqueueOutboxInput<T>,
  ): Promise<OutboxMessage> {
    const message = this.repo.create({
      eventId: input.eventId ?? randomUUID(),
      routingKey: input.routingKey,
      aggregateId: input.aggregateId ?? null,
      payload: input.payload,
      correlationId: input.correlationId ?? currentCorrelationId() ?? null,
      occurredAt: input.occurredAt ?? new Date(),
      status: OutboxStatus.PENDING,
      attempts: 0,
      nextAttemptAt: new Date(),
    });
    return manager.getRepository(OutboxMessage).save(message);
  }

  /** Evita enfileirar reconciliações duplicadas para o mesmo agregado. */
  async hasPending(
    manager: EntityManager,
    routingKey: string,
    aggregateId: string,
  ): Promise<boolean> {
    const total = await manager.getRepository(OutboxMessage).count({
      where: {
        routingKey,
        aggregateId,
        status: In([OutboxStatus.PENDING, OutboxStatus.PROCESSING]),
      },
    });
    return total > 0;
  }

  listPendingForMetrics(manager: EntityManager): Promise<number> {
    return manager.getRepository(OutboxMessage).count({
      where: {
        status: In([OutboxStatus.PENDING, OutboxStatus.PROCESSING]),
      },
    });
  }
}
