import { Controller, Logger, Optional } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { RabbitSubscribe } from '@golevelup/nestjs-rabbitmq';
import {
  EXCHANGES,
  OrdemServicoCanceladaEvent,
  QUEUES,
  ROUTING_KEYS,
} from '@trackland/contracts';
import {
  IdempotencyService,
  MetricService,
  unwrapEventEnvelope,
  withCorrelation,
} from '@trackland/shared';
import { EstoqueService } from '../estoque.service';

/** Consome `ordem.cancelada` e libera os dispositivos reservados. */
@Controller()
export class OrdemServicoCanceladaConsumer {
  private readonly logger = new Logger(OrdemServicoCanceladaConsumer.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly idempotency: IdempotencyService,
    private readonly estoque: EstoqueService,
    @Optional() private readonly metrics?: MetricService,
  ) {}

  @RabbitSubscribe({
    exchange: EXCHANGES.EVENTS,
    routingKey: ROUTING_KEYS.ORDEM_CANCELADA,
    queue: QUEUES.ESTOQUE_ORDEM_CANCELADA,
    queueOptions: {
      durable: true,
      deadLetterExchange: EXCHANGES.DLX,
    },
    createQueueIfNotExists: true,
  })
  async handle(message: unknown): Promise<void> {
    let envelope;
    try {
      envelope = unwrapEventEnvelope<OrdemServicoCanceladaEvent>(
        message,
        ROUTING_KEYS.ORDEM_CANCELADA,
      );
    } catch (error) {
      this.logger.error(
        `ordem.cancelada inválida; ignorada: ${(error as Error)?.message ?? error}`,
      );
      return;
    }

    await withCorrelation(
      envelope.correlationId ?? envelope.eventId,
      async () => {
        try {
          const liberadas = await this.dataSource.transaction(
            async (manager) => {
              const first = await this.idempotency.markProcessed(
                manager,
                envelope.eventId,
                envelope.eventType,
              );
              if (!first) return -1;

              return this.estoque.liberarPorOrdem(
                manager,
                envelope.payload.ordemServicoId,
              );
            },
          );

          if (liberadas < 0) {
            this.logger.log(
              `ordem.cancelada ${envelope.eventId} já processada; ignorada`,
            );
            return;
          }

          this.metrics
            ?.counter(
              'trackland_eventos_processados_total',
              'Eventos de mensageria processados',
              ['evento', 'resultado'],
            )
            .inc({
              evento: ROUTING_KEYS.ORDEM_CANCELADA,
              resultado: 'liberado',
            });

          await this.estoque.atualizarMetricas();
          this.logger.log(
            `ordem.cancelada ${envelope.eventId}: ${liberadas} reserva(s) liberada(s)`,
          );
        } catch (error) {
          this.logger.error(
            `ordem.cancelada ${envelope.eventId} falhou: ${(error as Error)?.message ?? error}`,
          );
          throw error;
        }
      },
    );
  }
}
