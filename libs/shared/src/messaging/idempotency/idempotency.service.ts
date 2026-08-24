import { IdempotencyRecord } from './idempotency-record.entity';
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

  /**
   * Claim atômico (M3/Spec 5 §5.3): INSERT ... ON CONFLICT DO NOTHING.
   * Retorna true se este consumidor GANHOU o direito de processar o evento;
   * false se outro consumidor já processou (ou está processando).
   */
  async claim(eventType: string, aggregateId: string): Promise<boolean> {
    try {
      await this.idempotencyRepo.insert({
        id: randomUUID(),
        eventType,
        aggregateId,
      });
      return true;
    } catch (error) {
      if (error instanceof QueryFailedError && error.driverError?.code === '23505') {
        return false;
      }
      throw error;
    }
  }

  /**
   * R17 (Spec 4 §4.7 × Spec 5 §5.3): remove uma claim óbsoleta. Usado quando
   * um evento republicado (reverificação) colide com a claim da tentativa
   * original que NÃO produziu trabalho (ex.: indisponibilidade sem reservas).
   */
  async delete(eventType: string, aggregateId: string): Promise<void> {
    await this.idempotencyRepo.delete({ eventType, aggregateId });
  }
}
