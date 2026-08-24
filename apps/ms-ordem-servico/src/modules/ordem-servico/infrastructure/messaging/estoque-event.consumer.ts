import { AmqpConnection, Nack, RabbitSubscribe } from '@golevelup/nestjs-rabbitmq';
import { Injectable, Logger } from '@nestjs/common';
import { context, SpanKind, trace } from '@opentelemetry/api';
import {
  EXCHANGES,
  QUEUES,
  RetryHelper,
  RK,
  validateEnvelope,
} from '@trackland/shared/messaging';
import { IdempotencyService } from '@trackland/shared/messaging/idempotency/idempotency.service';
import { TracingService } from '@trackland/shared/observability/tracing.service';
import { EstoqueIndisponivelHandler } from '../../application/handlers/estoque-indisponivel.handler';
import { EstoqueReservadoHandler } from '../../application/handlers/estoque-reservado.handler';
import type {
  EstoqueDisponivelNovamenteEventDto,
  EstoqueIndisponivelEventDto,
  EstoqueReservadoEventDto,
} from '../../application/ports/estoque-event-dtos';
import { EstoqueDisponivelNovamenteHandler } from './handlers/estoque-disponivel-novamente.handler';

/**
 * Consumidor da fila os.eventos-estoque (Spec 3 §3.3/§4, Spec 4 §4.3).
 * - Envelope nativo: payload inválido → DLQ terminal + ack (não retenta);
 * - claim() atômico por (routingKey, ordemServicoId);
 * - Protocolo de retry §3.4: nack(false) → delay → mesma routing key.
 */
@Injectable()
export class EstoqueEventConsumer {
  private readonly logger = new Logger(EstoqueEventConsumer.name);

  constructor(
    private readonly amqpConnection: AmqpConnection,
    private readonly idempotencyService: IdempotencyService,
    private readonly retryHelper: RetryHelper,
    private readonly reservadoHandler: EstoqueReservadoHandler,
    private readonly indisponivelHandler: EstoqueIndisponivelHandler,
    private readonly disponivelHandler: EstoqueDisponivelNovamenteHandler,
    private readonly tracingService: TracingService,
  ) {}

  @RabbitSubscribe({
    exchange: EXCHANGES.OS,
    routingKey: RK.ESTOQUE_WILDCARD,
    queue: QUEUES.OS_EVENTOS_ESTOQUE,
    queueOptions: {
      durable: true,
      deadLetterExchange: EXCHANGES.OS_DLX,
    },
    createQueueIfNotExists: true,
  })
  public async handleEstoqueEvent(msg: unknown, raw: any): Promise<void | Nack> {
    const eventType: string = raw.fields.routingKey;

    const extractedContext = this.tracingService.extractContext(raw.properties.headers ?? {});
    const span = this.tracingService.startSpan(`${eventType} process`, {
      kind: SpanKind.CONSUMER,
      attributes: {
        'messaging.system': 'rabbitmq',
        'messaging.destination.name': QUEUES.OS_EVENTOS_ESTOQUE,
        'messaging.operation': 'process',
        'messaging.destination.routing_key': eventType,
      },
    });

    return context.with(trace.setSpan(extractedContext, span), async () => {
      try {
        // Routing keys fora do contrato não pertencem a esta fila
        if (
          eventType !== RK.ESTOQUE_RESERVADO &&
          eventType !== RK.ESTOQUE_INDISPONIVEL &&
          eventType !== RK.ESTOQUE_DISPONIVEL
        ) {
          this.logger.warn(`Routing key desconhecida: ${eventType}, ignorando`);
          return;
        }

        // ⭐ Envelope nativo (Spec 3 §3.5): inválido → terminal + ack
        let data;
        try {
          data = await validateEnvelope(msg, eventType);
        } catch (error) {
          this.logger.error(`Mensagem inválida para ${eventType}: ${(error as Error).message}`);
          span.setAttribute('error.type', 'validation');
          await this.retryHelper.sendToTerminalDlq(
            this.amqpConnection,
            msg,
            error as Error,
            eventType,
          );
          return;
        }

        const aggregateId = (data as { ordemServicoId?: string }).ordemServicoId ?? '';
        if (aggregateId) span.setAttribute('ordem_servico.id', aggregateId);

        // ⭐ M3: claim atômico — duplicado descartado silenciosamente
        if (aggregateId) {
          const claimed = await this.idempotencyService.claim(eventType, aggregateId);
          if (!claimed) {
            this.logger.warn(`Evento duplicado ignorado: ${eventType} - ${aggregateId}`);
            span.setAttribute('idempotent_skip', true);
            span.setAttribute('idempotent_key', `${eventType}:${aggregateId}`);
            return;
          }
        }

        switch (eventType) {
          case RK.ESTOQUE_RESERVADO:
            await this.reservadoHandler.handle(data as EstoqueReservadoEventDto);
            break;
          case RK.ESTOQUE_INDISPONIVEL:
            await this.indisponivelHandler.handle(data as EstoqueIndisponivelEventDto);
            break;
          case RK.ESTOQUE_DISPONIVEL:
            await this.disponivelHandler.handle(
              data as EstoqueDisponivelNovamenteEventDto,
            );
            break;
        }
      } catch (error) {
        this.logger.error(`Falha ao processar evento ${eventType}: ${(error as Error).message}`);
        span.recordException(error as Error);

        const decision = await this.retryHelper.handleFailure(
          this.amqpConnection,
          msg,
          error as Error,
          { mainQueue: QUEUES.OS_EVENTOS_ESTOQUE, routingKey: eventType },
        );

        if (decision === 'nack-retry') {
          // DLX → os.eventos-estoque.delay → retorno automático após TTL
          throw new Nack(false);
        }
        // ack-terminal
      } finally {
        span.end();
      }
    });
  }
}
