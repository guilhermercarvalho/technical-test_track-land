import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import {
  HttpIdempotencyRecord,
  HttpIdempotencyStatus,
} from './http-idempotency.entity';

export interface IdempotentResponse<T> {
  status: number;
  body: T;
}

export interface IdempotentResult<T> extends IdempotentResponse<T> {
  replayed: boolean;
}

const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Idempotência HTTP para POSTs com header `Idempotency-Key`.
 *
 * O claim, a execução do handler e a gravação da resposta acontecem na mesma
 * transação. Assim não existe resposta 2xx sem registro nem registro COMPLETED
 * sem efeito de negócio.
 */
@Injectable()
export class HttpIdempotencyService {
  private readonly logger = new Logger(HttpIdempotencyService.name);

  constructor(private readonly dataSource: DataSource) {}

  async execute<T>(
    key: string,
    requestHash: string,
    handler: (manager: EntityManager) => Promise<IdempotentResponse<T>>,
  ): Promise<IdempotentResult<T>> {
    return this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(HttpIdempotencyRecord);
      const now = new Date();
      const existing = await this.claim(manager, key, requestHash, now);

      if (existing) {
        if (existing.requestHash !== requestHash) {
          throw new ConflictException(
            'Idempotency-Key reutilizada com payload diferente',
          );
        }
        if (
          existing.status === HttpIdempotencyStatus.COMPLETED &&
          existing.responseStatus !== null &&
          existing.responseBody !== null
        ) {
          return {
            replayed: true,
            status: existing.responseStatus,
            body: existing.responseBody as T,
          };
        }
        throw new ConflictException(
          'Já existe uma requisição em andamento para esta Idempotency-Key',
        );
      }

      try {
        const result = await handler(manager);
        await repo.update(
          { key },
          {
            status: HttpIdempotencyStatus.COMPLETED,
            responseStatus: result.status,
            responseBody: result.body as never,
            expiresAt: new Date(now.getTime() + DEFAULT_TTL_MS),
          },
        );
        return { ...result, replayed: false };
      } catch (error) {
        // A transação será revertida; o claim some e o cliente pode tentar de novo.
        this.logger.warn(
          `Idempotency-Key ${key} falhou; claim revertido: ${(error as Error)?.message ?? error}`,
        );
        throw error;
      }
    });
  }

  /** Retorna o registro existente ou `null` se o claim foi adquirido. */
  private async claim(
    manager: EntityManager,
    key: string,
    requestHash: string,
    now: Date,
  ): Promise<HttpIdempotencyRecord | null> {
    const inserted = await manager
      .createQueryBuilder()
      .insert()
      .into(HttpIdempotencyRecord)
      .values({
        key,
        requestHash,
        status: HttpIdempotencyStatus.PENDING,
        expiresAt: new Date(now.getTime() + DEFAULT_TTL_MS),
      })
      .orIgnore()
      .returning(['key'])
      .execute();

    if (Array.isArray(inserted.raw) && inserted.raw.length > 0) {
      return null;
    }

    return manager.getRepository(HttpIdempotencyRecord).findOneBy({ key });
  }

  async cleanup(): Promise<number> {
    const result = await this.dataSource
      .getRepository(HttpIdempotencyRecord)
      .createQueryBuilder()
      .delete()
      .from('http_idempotency')
      .where('"expiresAt" < now()')
      .execute();
    return result.affected ?? 0;
  }
}
