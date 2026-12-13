import { Controller, Logger, Optional } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { RabbitSubscribe } from '@golevelup/nestjs-rabbitmq';
import {
  EXCHANGES,
  OrdemServicoCriadaEvent,
  QUEUES,
  ROUTING_KEYS,
} from '@trackland/contracts';
import {
  IdempotencyService,
  MetricService,
  OutboxService,
  unwrapEventEnvelope,
  withCorrelation,
} from '@trackland/shared';
import { EstoqueService, ResultadoReserva } from '../estoque.service';

type ResultadoTransacao =
  { duplicado: true } | { duplicado: false; resultado: ResultadoReserva };

/**
 * Consome `ordem.criada` e tenta reservar os dispositivos exigidos pelo perfil.
 * - Idempotência, reserva e evento de resposta (outbox) na MESMA transação.
 * - Perfil não mapeado / estoque insuficiente NÃO são erros: viram o evento
 *   `estoque.indisponivel` (resposta de negócio) e a mensagem é confirmada.
 * - Evento duplicado é descartado; se já existem reservas ativas para a OS
 *   (republicação/reconciliação), o evento é reemitido com sucesso.
 */
@Controller()
export class OrdemServicoCriadaConsumer {
  private readonly logger = new Logger(OrdemServicoCriadaConsumer.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly idempotency: IdempotencyService,
    private readonly estoque: EstoqueService,
    private readonly outbox: OutboxService,
    @Optional() private readonly metrics?: MetricService,
  ) {}

  @RabbitSubscribe({
    exchange: EXCHANGES.EVENTS,
    routingKey: ROUTING_KEYS.ORDEM_CRIADA,
    queue: QUEUES.ESTOQUE_ORDEM_CRIADA,
    queueOptions: {
      durable: true,
      deadLetterExchange: EXCHANGES.DLX,
    },
    createQueueIfNotExists: true,
  })
  async handle(message: unknown): Promise<void> {
    let envelope;
    try {
      envelope = unwrapEventEnvelope<OrdemServicoCriadaEvent>(
        message,
        ROUTING_KEYS.ORDEM_CRIADA,
      );
    } catch (error) {
      this.logger.error(
        `ordem.criada inválida; ignorada: ${(error as Error)?.message ?? error}`,
      );
      return;
    }

    await withCorrelation(
      envelope.correlationId ?? envelope.eventId,
      async () => {
        const { ordemServicoId, perfilMonitoramentoId } = envelope.payload;

        try {
          const resultado = await this.dataSource.transaction(
            async (manager): Promise<ResultadoTransacao> => {
              const first = await this.idempotency.markProcessed(
                manager,
                envelope.eventId,
                envelope.eventType,
              );
              if (!first) return { duplicado: true };

              const reserva = await this.estoque.reservar(
                manager,
                ordemServicoId,
                perfilMonitoramentoId,
              );

              if (reserva.tipo === 'reservado') {
                await this.outbox.enqueue(manager, {
                  routingKey: ROUTING_KEYS.ESTOQUE_RESERVADO,
                  aggregateId: ordemServicoId,
                  correlationId: envelope.correlationId,
                  payload: {
                    ordemServicoId,
                    dispositivosReservados: reserva.dispositivos,
                  },
                });
              } else {
                await this.outbox.enqueue(manager, {
                  routingKey: ROUTING_KEYS.ESTOQUE_INDISPONIVEL,
                  aggregateId: ordemServicoId,
                  correlationId: envelope.correlationId,
                  payload: {
                    ordemServicoId,
                    motivo: reserva.motivo,
                    dispositivosFaltantes: reserva.faltantes,
                  },
                });
              }

              return { duplicado: false, resultado: reserva };
            },
          );

          if (resultado.duplicado) {
            this.logger.log(
              `ordem.criada ${envelope.eventId} já processada; ignorada`,
            );
            return;
          }

          this.record(
            resultado.resultado.tipo === 'reservado'
              ? 'reservado'
              : 'indisponivel',
          );
          await this.estoque.atualizarMetricas();
        } catch (error) {
          this.logger.error(
            `ordem.criada ${envelope.eventId} falhou: ${(error as Error)?.message ?? error}`,
          );
          // Erro transitório: deixa o broker reencaminhar (DLX/DLQ).
          throw error;
        }
      },
    );
  }

  private record(resultado: 'reservado' | 'indisponivel'): void {
    this.metrics
      ?.counter(
        'trackland_eventos_processados_total',
        'Eventos de mensageria processados',
        ['evento', 'resultado'],
      )
      .inc({ evento: ROUTING_KEYS.ORDEM_CRIADA, resultado });
  }
}
