import { AmqpConnection, Nack, RabbitSubscribe } from '@golevelup/nestjs-rabbitmq';
import { Injectable, Logger } from '@nestjs/common';
import { context, SpanKind, trace } from '@opentelemetry/api';
import {
  EXCHANGES,
  OsCanceladaData,
  QUEUES,
  RetryHelper,
  RK,
  validateEnvelope,
} from '@trackland/shared/messaging';
import { IdempotencyService } from '@trackland/shared/messaging/idempotency/idempotency.service';
import { MetricService } from '@trackland/shared/observability/metric.service';
import { TracingService } from '@trackland/shared/observability/tracing.service';
import { LiberarReservasPorCancelamentoUseCase } from '../../../application/use-cases/liberar-reservas-por-cancelamento.use-case';

/**
 * Consumidor de os.cancelada (Spec 5 §5.9).
 * - claim() canônico no consumer (chave paralela 'cancelamento' removida);
 * - reserva já liberada / OS inexistente → ack silencioso.
 */
@Injectable()
export class OrdemServicoCanceladaConsumer {
  private readonly logger = new Logger(OrdemServicoCanceladaConsumer.name);

  constructor(
    private readonly amqpConnection: AmqpConnection,
    private readonly liberarUseCase: LiberarReservasPorCancelamentoUseCase,
    private readonly idempotencyService: IdempotencyService,
    private readonly retryHelper: RetryHelper,
    private readonly tracingService: TracingService,
    private readonly metricService: MetricService,
  ) {}

  @RabbitSubscribe({
    exchange: EXCHANGES.OS,
    routingKey: RK.OS_CANCELADA,
    queue: QUEUES.ESTOQUE_OS_CANCELADA,
    queueOptions: {
      durable: true,
      deadLetterExchange: EXCHANGES.OS_DLX,
    },
    createQueueIfNotExists: true,
  })
  async handle(message: unknown, rawMessage: any): Promise<void | Nack> {
    const startTime = Date.now();
    const extractedContext = this.tracingService.extractContext(
      rawMessage?.properties?.headers ?? {},
    );
    const span = this.tracingService.startSpan('estoque.os-cancelada process', {
      kind: SpanKind.CONSUMER,
      attributes: {
        'messaging.system': 'rabbitmq',
        'messaging.destination.name': QUEUES.ESTOQUE_OS_CANCELADA,
        'messaging.operation': 'process',
      },
    });

    await context.with(trace.setSpan(extractedContext, span), async () => {
      try {
        let data;
        try {
          data = await validateEnvelope(message, RK.OS_CANCELADA);
        } catch (error) {
          this.logger.error(`Payload inválido (os.cancelada): ${(error as Error).message}`);
          span.setAttribute('error.type', 'validation');
          await this.retryHelper.sendToTerminalDlq(
            this.amqpConnection,
            message,
            error as Error,
            RK.OS_CANCELADA,
          );
          return;
        }

        
        span.setAttribute('ordem_servico.id', data.ordemServicoId);

        // ⭐ M3: claim atômico no consumer
        const claimed = await this.idempotencyService.claim(
          RK.OS_CANCELADA,
          data.ordemServicoId,
        );
        if (!claimed) {
          this.logger.warn(`Cancelamento duplicado ignorado para OS ${data.ordemServicoId}`);
          span.setAttribute('idempotent_skip', true);
          return;
        }

        await this.liberarUseCase.execute(data.ordemServicoId);

        this.metricService.getCounter('ms_estoque_eventos_recebidos_total', {
          description: 'Total de eventos recebidos',
          labelNames: ['evento', 'resultado'],
        }).inc({ evento: RK.OS_CANCELADA, resultado: 'sucesso' }, 1);

        const duration = (Date.now() - startTime) / 1000;
        this.metricService.getHistogram('ms_estoque_tempo_liberacao_seconds', {
          description: 'Tempo de liberação de reservas',
          buckets: [0.1, 0.5, 1, 2, 5, 10],
          labelNames: ['status'],
        }).observe({ status: 'sucesso' }, duration);
      } catch (error) {
        this.logger.error(`Erro ao processar os.cancelada: ${(error as Error).message}`);
        span.recordException(error as Error);

        this.metricService.getCounter('ms_estoque_eventos_recebidos_total', {
          description: 'Total de eventos recebidos',
          labelNames: ['evento', 'resultado'],
        }).inc({ evento: RK.OS_CANCELADA, resultado: 'erro' }, 1);

        const decision = await this.retryHelper.handleFailure(
          this.amqpConnection,
          message,
          error as Error,
          { mainQueue: QUEUES.ESTOQUE_OS_CANCELADA, routingKey: RK.OS_CANCELADA },
        );

        if (decision === 'nack-retry') {
          throw new Nack(false);
        }
      } finally {
        span.end();
      }
    });
  }
}
