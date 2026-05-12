import { AmqpConnection } from '@golevelup/nestjs-rabbitmq';
import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectEntityManager } from '@nestjs/typeorm';
import { EntityManager } from 'typeorm';
import { OutboxMessage, OutboxStatus } from '../persistence/outbox-message.entity';
import { isRetryableError } from './error-classifier.util';

@Injectable()
export class OutboxPublisherService {
  private readonly logger = new Logger(OutboxPublisherService.name);
  private readonly MAX_RETRIES = 5;
  private readonly BASE_DELAY_MS = 1000; // 1 segundo

  constructor(
    @InjectEntityManager()
    private readonly entityManager: EntityManager,
    private readonly amqpConnection: AmqpConnection,
  ) { }

  @Cron('*/10 * * * * *')
  async publishPendingMessages() {
    // 1. Adquirir mensagens com lock rápido e marcá-las como PROCESSING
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

      // Marca como PROCESSING imediatamente e salva
      for (const msg of messages) {
        msg.status = OutboxStatus.PROCESSING;
        await manager.save(msg);
        processingMessages.push(msg);
      }

      this.logger.debug(`Marcadas ${processingMessages.length} mensagens como PROCESSING`);
    });

    // 2. Processar cada mensagem fora da transação
    for (const msg of processingMessages) {
      await this.processMessage(msg);
    }
  }

  private async processMessage(msg: OutboxMessage): Promise<void> {
    let published = false;

    for (let attempt = 0; attempt < this.MAX_RETRIES; attempt++) {
      try {
        await this.amqpConnection.publish(
          'ordem-servico.exchange',
          msg.type,
          msg.payload,
          { persistent: true },
        );

        // Sucesso
        msg.status = OutboxStatus.PUBLISHED;
        published = true;
        this.logger.debug(`Mensagem ${msg.id} publicada com sucesso`);
        break;
      } catch (error) {
        msg.attemptCount = (msg.attemptCount ?? 0) + 1;

        // Erro permanente
        if (!isRetryableError(error)) {
          msg.status = OutboxStatus.FAILED;
          this.logger.error(
            `Falha permanente ao publicar mensagem ${msg.id}: ${(error as Error).message}`,
          );
          break;
        }

        // Última tentativa
        if (attempt === this.MAX_RETRIES - 1) {
          msg.status = OutboxStatus.FAILED;
          this.logger.error(
            `Esgotadas ${this.MAX_RETRIES} tentativas para mensagem ${msg.id}: ${(error as Error).message}`,
          );
          break;
        }

        // Backoff antes da próxima tentativa
        const delay = this.BASE_DELAY_MS * Math.pow(2, attempt) + Math.random() * 500;
        this.logger.warn(
          `Tentativa ${attempt + 1}/${this.MAX_RETRIES} falhou para mensagem ${msg.id}. Aguardando ${delay.toFixed(0)}ms...`,
        );
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }

    // 3. Persiste o resultado final (published ou failed) – sem transação longa
    try {
      await this.entityManager.save(msg);
    } catch (saveError) {
      this.logger.error(
        `Erro ao atualizar status da mensagem ${msg.id}: ${(saveError as Error).message}`,
      );
      // Se falhar ao salvar, o pior cenário é a mensagem ser reprocessada novamente no futuro (at‑least‑once)
    }
  }
}
