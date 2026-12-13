import { Controller, Logger, NotFoundException } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { DataSource } from 'typeorm';
import { RabbitSubscribe } from '@golevelup/nestjs-rabbitmq';
import {
  EstoqueIndisponivelEvent,
  EstoqueReservadoEvent,
  EXCHANGES,
  QUEUES,
  ROUTING_KEYS,
} from '@trackland/contracts';
import {
  IdempotencyService,
  unwrapEventEnvelope,
  withCorrelation,
} from '@trackland/shared';
import { OrdensService } from './ordens.service';

/**
 * Consumidor das respostas do estoque.
 * O registro de idempotência e o efeito na OS rodam na MESMA transação.
 * Mensagens inválidas/não aplicáveis são confirmadas (ack) para não
 * contaminarem a DLQ; erros transitórios são propagados ao broker.
 */
@Controller()
export class EstoqueEventConsumer {
  private readonly logger = new Logger(EstoqueEventConsumer.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly ordens: OrdensService,
    private readonly idempotency: IdempotencyService,
  ) {}

  @RabbitSubscribe({
    exchange: EXCHANGES.EVENTS,
    routingKey: ROUTING_KEYS.ESTOQUE_RESERVADO,
    queue: QUEUES.ORDEM_ESTOQUE_RESERVADO,
    queueOptions: {
      durable: true,
      deadLetterExchange: EXCHANGES.DLX,
    },
    createQueueIfNotExists: true,
  })
  @SkipThrottle()
  async onReservado(message: unknown): Promise<void> {
    const envelope = this.parse<EstoqueReservadoEvent>(
      message,
      ROUTING_KEYS.ESTOQUE_RESERVADO,
      'estoque.reservado',
    );
    if (!envelope) return;

    await withCorrelation(
      envelope.correlationId ?? envelope.eventId,
      async () => {
        try {
          const aplicado = await this.dataSource.transaction(
            async (manager) => {
              const first = await this.idempotency.markProcessed(
                manager,
                envelope.eventId,
                envelope.eventType,
              );
              if (!first) return false;

              await this.ordens.alocarIn(
                manager,
                envelope.payload.ordemServicoId,
                envelope.payload.dispositivosReservados ?? [],
              );
              return true;
            },
          );

          this.logger.log(
            aplicado
              ? `estoque.reservado ${envelope.eventId} aplicado à OS ${envelope.payload.ordemServicoId}`
              : `estoque.reservado ${envelope.eventId} já processado; ignorado`,
          );
        } catch (error) {
          this.handleError('estoque.reservado', envelope.eventId, error);
        }
      },
    );
  }

  @RabbitSubscribe({
    exchange: EXCHANGES.EVENTS,
    routingKey: ROUTING_KEYS.ESTOQUE_INDISPONIVEL,
    queue: QUEUES.ORDEM_ESTOQUE_INDISPONIVEL,
    queueOptions: {
      durable: true,
      deadLetterExchange: EXCHANGES.DLX,
    },
    createQueueIfNotExists: true,
  })
  @SkipThrottle()
  async onIndisponivel(message: unknown): Promise<void> {
    const envelope = this.parse<EstoqueIndisponivelEvent>(
      message,
      ROUTING_KEYS.ESTOQUE_INDISPONIVEL,
      'estoque.indisponivel',
    );
    if (!envelope) return;

    await withCorrelation(
      envelope.correlationId ?? envelope.eventId,
      async () => {
        try {
          const aplicado = await this.dataSource.transaction(
            async (manager) => {
              const first = await this.idempotency.markProcessed(
                manager,
                envelope.eventId,
                envelope.eventType,
              );
              if (!first) return false;

              await this.ordens.marcarPendenteIn(
                manager,
                envelope.payload.ordemServicoId,
                envelope.payload.motivo,
              );
              return true;
            },
          );

          this.logger.log(
            aplicado
              ? `estoque.indisponivel ${envelope.eventId} aplicado à OS ${envelope.payload.ordemServicoId}`
              : `estoque.indisponivel ${envelope.eventId} já processado; ignorado`,
          );
        } catch (error) {
          this.handleError('estoque.indisponivel', envelope.eventId, error);
        }
      },
    );
  }

  private parse<T extends { ordemServicoId?: string }>(
    message: unknown,
    expectedType: string,
    label: string,
  ) {
    try {
      const envelope = unwrapEventEnvelope<T>(message, expectedType);
      if (!envelope.payload.ordemServicoId) {
        this.logger.warn(`${label} sem ordemServicoId; ignorado`);
        return null;
      }
      return envelope;
    } catch (error) {
      this.logger.error(
        `${label} inválido; ignorado: ${(error as Error)?.message ?? error}`,
      );
      return null;
    }
  }

  private handleError(label: string, eventId: string, error: unknown): void {
    if (error instanceof NotFoundException) {
      this.logger.warn(`${label} ${eventId} ignorado: ${error.message}`);
      return;
    }
    this.logger.error(
      `${label} ${eventId} falhou: ${(error as Error)?.message ?? error}`,
    );
    // Propaga para o broker aplicar retry/DLQ.
    throw error;
  }
}
