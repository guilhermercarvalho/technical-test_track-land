import { Injectable, Logger } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { IdempotencyRecord } from './idempotency.entity';

const DEFAULT_RETENTION_DAYS = 7;

/**
 * Idempotência transacional por `eventId`.
 *
 * `markProcessed` insere o eventId como PK no MESMO EntityManager/transação
 * do efeito de negócio. O `INSERT ... ON CONFLICT DO NOTHING RETURNING` é
 * atômico e **não aborta a transação** em caso de duplicata (diferente de
 * capturar unique_violation), garantindo que o efeito e o registro avancem
 * juntos. Retorna `true` somente quando o evento foi inserido agora.
 */
@Injectable()
export class IdempotencyService {
  private readonly logger = new Logger(IdempotencyService.name);

  async markProcessed(
    manager: EntityManager,
    eventId: string,
    eventType: string,
  ): Promise<boolean> {
    if (!eventId) {
      return true;
    }

    const result = await manager
      .createQueryBuilder()
      .insert()
      .into(IdempotencyRecord)
      .values({ eventId, eventType })
      .orIgnore()
      .returning(['eventId'])
      .execute();

    return Array.isArray(result.raw) && result.raw.length > 0;
  }

  /** Remove registros antigos para evitar crescimento indefinido da tabela. */
  async cleanup(
    manager: EntityManager,
    days = DEFAULT_RETENTION_DAYS,
  ): Promise<number> {
    const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const result = await manager
      .createQueryBuilder()
      .delete()
      .from('message_idempotency')
      .where('"processadoEm" < :cutoff', { cutoff })
      .execute();
    const removed = result.affected ?? 0;
    if (removed > 0) {
      this.logger.log(`Idempotência: ${removed} registro(s) antigos removidos`);
    }
    return removed;
  }
}
