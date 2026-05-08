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
    await this.entityManager.transaction(async (manager) => {
      // 1. Busca mensagens pendentes com bloqueio pessimista para evitar concorrência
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

      this.logger.debug(`Processando ${messages.length} mensagens pendentes`);

      // 2. Para cada mensagem, tenta publicar com retry
      for (const msg of messages) {
        let published = false;

        for (let attempt = 0; attempt < this.MAX_RETRIES; attempt++) {
          try {
            await this.amqpConnection.publish(
              'ordem-servico.exchange',
              msg.type,
              msg.payload,
              { persistent: true },
            );

            // Sucesso: marca como publicada e sai do loop
            msg.status = OutboxStatus.PUBLISHED;
            published = true;
            this.logger.debug(`Mensagem ${msg.id} publicada com sucesso`);
            break;
          } catch (error) {
            // Atualiza o contador de tentativas (cuidado para não perder valor anterior)
            msg.attemptCount = (msg.attemptCount ?? 0) + 1;

            // Se o erro NÃO é retentável, marca como falha permanente imediatamente
            if (!isRetryableError(error)) {
              msg.status = OutboxStatus.FAILED;
              this.logger.error(
                `Falha permanente ao publicar mensagem ${msg.id}: ${(error as Error).message}`,
              );
              break;
            }

            // Se já atingiu o limite de tentativas, desiste
            if (attempt === this.MAX_RETRIES - 1) {
              msg.status = OutboxStatus.FAILED;
              this.logger.error(
                `Esgotadas ${this.MAX_RETRIES} tentativas para mensagem ${msg.id}: ${(error as Error).message}`,
              );
              break;
            }

            // Backoff exponencial com jitter (100ms a 500ms aleatório)
            const delay =
              this.BASE_DELAY_MS * Math.pow(2, attempt) + Math.random() * 500;
            this.logger.warn(
              `Tentativa ${attempt + 1}/${this.MAX_RETRIES} falhou para mensagem ${msg.id}. ` +
              `Aguardando ${delay.toFixed(0)}ms...`,
            );

            // Aguarda antes da próxima tentativa (backoff)
            await new Promise((resolve) => setTimeout(resolve, delay));
          }
        }

        // 3. Persiste a alteração de status (e attemptCount) independentemente do resultado
        try {
          await manager.save(msg);
        } catch (saveError) {
          // Se falhar ao salvar o status, loga mas não interrompe o lote
          this.logger.error(
            `Erro ao atualizar status da mensagem ${msg.id}: ${(saveError as Error).message}`,
          );
        }
      }
    });
  }
}
