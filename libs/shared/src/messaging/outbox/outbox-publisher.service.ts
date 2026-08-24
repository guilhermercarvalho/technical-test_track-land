import { AmqpConnection } from '@golevelup/nestjs-rabbitmq';
import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectEntityManager } from '@nestjs/typeorm';
import { EntityManager } from 'typeorm';
import { OutboxMessage, OutboxStatus } from './outbox-message.entity';
import { isRetryableError } from '../error-classifier.util';
import { EXCHANGES } from '../topology';

const MAX_RETRIES = 5;
const BASE_DELAY_MS = 1000;
/** Idade máxima de uma mensagem em PROCESSING antes do reaper recuperá-la */
const STALE_PROCESSING_MS = 120_000;

@Injectable()
export class OutboxPublisherService {
  private readonly logger = new Logger(OutboxPublisherService.name);

  constructor(
    @InjectEntityManager()
    private readonly entityManager: EntityManager,
    private readonly amqpConnection: AmqpConnection,
  ) { }

  /** Publica mensagens PENDING — cron 5s (Spec 4 §4.2) */
  @Cron('*/5 * * * * *')
  async publishPendingMessages() {
    const processingMessages: OutboxMessage[] = [];

    await this.entityManager.transaction(async (manager) => {
      const messages = await manager
        .createQueryBuilder(OutboxMessage, 'outbox')
        .where('outbox.status = :status', { status: OutboxStatus.PENDING })
        .orderBy('outbox.createdAt', 'ASC')
        .setLock('pessimistic_write')
        .setOnLocked('skip_locked')
        .take(10)
        .getMany();

      if (messages.length === 0) {
        return;
      }

      for (const msg of messages) {
        msg.status = OutboxStatus.PROCESSING;
        await manager.save(msg);
        processingMessages.push(msg);
      }

      this.logger.debug(`Marcadas ${processingMessages.length} mensagens como PROCESSING`);
    });

    for (const msg of processingMessages) {
      await this.processMessage(msg);
    }
  }

  /**
   * Reaper (M1/Spec 4 §4.2): mensagens órfãs em PROCESSING (crash no meio do
   * fluxo) voltam para PENDING após 120s e são republicadas. At-least-once.
   */
  @Cron('*/30 * * * * *')
  async reprocessStaleProcessing() {
    const cutoff = new Date(Date.now() - STALE_PROCESSING_MS);
    const result = await this.entityManager
      .createQueryBuilder()
      .update(OutboxMessage)
      .set({ status: OutboxStatus.PENDING })
      .where('status = :status AND updatedAt < :cutoff', {
        status: OutboxStatus.PROCESSING,
        cutoff,
      })
      .returning('id')
      .execute();

    if (result.affected && result.affected > 0) {
      this.logger.warn(`Reaper devolveu ${result.affected} mensagem(ns) PROCESSING → PENDING`);
    }
  }

  private async processMessage(msg: OutboxMessage): Promise<void> {
    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      try {
        // Payload é o ENVELOPE nativo (Spec 3 §3.5) persistido em jsonb
        await this.amqpConnection.publish(
          EXCHANGES.OS,
          msg.routingKey,
          typeof msg.payload === 'string' ? JSON.parse(msg.payload) : msg.payload,
          { persistent: true },
        );

        msg.status = OutboxStatus.PUBLISHED;
        this.logger.debug(`Mensagem ${msg.id} publicada com sucesso`);
        break;
      } catch (error) {
        msg.attemptCount = (msg.attemptCount ?? 0) + 1;

        if (!isRetryableError(error)) {
          msg.status = OutboxStatus.FAILED;
          this.logger.error(
            `Falha permanente ao publicar mensagem ${msg.id}: ${(error as Error).message}`,
          );
          break;
        }

        if (attempt === MAX_RETRIES - 1) {
          msg.status = OutboxStatus.FAILED;
          this.logger.error(
            `Esgotadas ${MAX_RETRIES} tentativas para mensagem ${msg.id}: ${(error as Error).message}`,
          );
          break;
        }

        const delay = BASE_DELAY_MS * Math.pow(2, attempt) + Math.random() * 500;
        this.logger.warn(
          `Tentativa ${attempt + 1}/${MAX_RETRIES} falhou para mensagem ${msg.id}. Aguardando ${delay.toFixed(0)}ms...`,
        );
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }

    try {
      await this.entityManager.save(msg);
    } catch (saveError) {
      this.logger.error(
        `Erro ao atualizar status da mensagem ${msg.id}: ${(saveError as Error).message}`,
      );
    }
  }
}
