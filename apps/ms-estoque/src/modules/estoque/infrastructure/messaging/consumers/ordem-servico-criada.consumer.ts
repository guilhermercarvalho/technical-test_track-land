import { AmqpConnection, Nack, RabbitSubscribe } from '@golevelup/nestjs-rabbitmq';
import { Injectable, Logger } from '@nestjs/common';
import { InjectEntityManager } from '@nestjs/typeorm';
import { EntityManager } from 'typeorm';
import { context, SpanKind, trace } from '@opentelemetry/api';
import {
  EXCHANGES,
  OsCriadaData,
  QUEUES,
  RetryHelper,
  RK,
  validateEnvelope,
} from '@trackland/shared/messaging';
import { IdempotencyService } from '@trackland/shared/messaging/idempotency/idempotency.service';
import { MetricService } from '@trackland/shared/observability/metric.service';
import { TracingService } from '@trackland/shared/observability/tracing.service';
import { ProcessarOrdemServicoCriadaUseCase } from '../../../application/use-cases/processar-ordem-servico-criada.use-case';
import { PerfilNaoMapeadoException } from '../../../domain/exceptions/estoque.exception';
import { ReservaEntity } from '../../persistence/reserva.entity';
import { EstoquePublisher } from '../estoque.publisher';

/**
 * Consumidor de os.criada (Spec 5 §5.1–§5.3).
 * Idempotência canônica via claim() ANTES do use case (chave paralela
 * 'PROCESSAR_OS' removida). C3: PerfilNaoMapeado → resposta de negócio.
 */
@Injectable()
export class OrdemServicoCriadaConsumer {
  private readonly logger = new Logger(OrdemServicoCriadaConsumer.name);

  constructor(
    private readonly amqpConnection: AmqpConnection,
    @InjectEntityManager()
    private readonly entityManager: EntityManager,
    private readonly processarUseCase: ProcessarOrdemServicoCriadaUseCase,
    private readonly estoquePublisher: EstoquePublisher,
    private readonly idempotencyService: IdempotencyService,
    private readonly retryHelper: RetryHelper,
    private readonly tracingService: TracingService,
    private readonly metricService: MetricService,
  ) {}

  @RabbitSubscribe({
    exchange: EXCHANGES.OS,
    routingKey: RK.OS_CRIADA,
    queue: QUEUES.ESTOQUE_OS_CRIADA,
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
    const span = this.tracingService.startSpan('estoque.os-criada process', {
      kind: SpanKind.CONSUMER,
      attributes: {
        'messaging.system': 'rabbitmq',
        'messaging.destination.name': QUEUES.ESTOQUE_OS_CRIADA,
        'messaging.operation': 'process',
      },
    });

    await context.with(trace.setSpan(extractedContext, span), async () => {
      try {
        // ⭐ Envelope nativo (Spec 3 §3.5): payload inválido → DLQ terminal + ack
        let data;
        try {
          data = await validateEnvelope(message, RK.OS_CRIADA);
        } catch (error) {
          this.logger.error(`Payload inválido (os.criada): ${(error as Error).message}`);
          span.setAttribute('error.type', 'validation');
          await this.retryHelper.sendToTerminalDlq(
            this.amqpConnection,
            message,
            error as Error,
            RK.OS_CRIADA,
          );
          return;
        }

        const { ordemServicoId, perfilMonitoramentoId } = data as OsCriadaData;
        span.setAttribute('ordem_servico.id', ordemServicoId);

        // ⭐ M3: claim atômico — duplicado é descartado silenciosamente
        const claimed = await this.idempotencyService.claim(RK.OS_CRIADA, ordemServicoId);
        if (!claimed) {
          // ⭐ R17 (Spec 4 §4.7 × §5.3): republicação da reverificação colide
          // com a claim da tentativa original. Se NÃO há reservas para a OS, a
          // tentativa anterior não produziu trabalho → reprocessa.
          const reservasExistentes = await this.entityManager.count(ReservaEntity, {
            where: { ordemServicoId },
          });
          if (reservasExistentes === 0) {
            await this.idempotencyService.delete(RK.OS_CRIADA, ordemServicoId);
            const reclaimed = await this.idempotencyService.claim(RK.OS_CRIADA, ordemServicoId);
            if (!reclaimed) {
              this.logger.warn(`Reverificação concorrida para OS ${ordemServicoId}; ignorando`);
              return;
            }
            this.logger.log(`Reverificação aceita para OS ${ordemServicoId}`);
          } else {
            this.logger.warn(`Evento duplicado ignorado para OS ${ordemServicoId}`);
            span.setAttribute('idempotent_skip', true);
            return;
          }
        }

        try {
          await this.processarUseCase.execute(ordemServicoId, perfilMonitoramentoId);

          this.metricService.getCounter('ms_estoque_eventos_recebidos_total', {
            description: 'Total de eventos recebidos',
            labelNames: ['evento', 'resultado'],
          }).inc({ evento: RK.OS_CRIADA, resultado: 'sucesso' }, 1);

          const duration = (Date.now() - startTime) / 1000;
          this.metricService.getHistogram('ms_estoque_tempo_reserva_seconds', {
            description: 'Tempo de reserva de dispositivos',
            buckets: [0.1, 0.5, 1, 2, 5, 10],
            labelNames: ['status'],
          }).observe({ status: 'sucesso' }, duration);
        } catch (error) {
          // ⭐ C3: perfil sem mapeamento é RESPOSTA DE NEGÓCIO
          if (error instanceof PerfilNaoMapeadoException) {
            this.logger.log(`Perfil não mapeado para OS ${ordemServicoId}: ${error.message}`);
            span.setAttribute('resultado', 'perfil_nao_mapeado');
            await this.estoquePublisher.publishIndisponivel(
              ordemServicoId,
              [],
              'PERFIL_NAO_MAPEADO',
            );
            return;
          }
          throw error;
        }
      } catch (error) {
        this.logger.error(`Erro ao processar os.criada: ${(error as Error).message}`);
        span.recordException(error as Error);

        const decision = await this.retryHelper.handleFailure(
          this.amqpConnection,
          message,
          error as Error,
          { mainQueue: QUEUES.ESTOQUE_OS_CRIADA, routingKey: RK.OS_CRIADA },
        );

        if (decision === 'nack-retry') {
          // DLX → fila .delay → volta com a mesma routing key após TTL (C2)
          throw new Nack(false);
        }
        // ack-terminal: mensagem já está na DLQ terminal
      } finally {
        span.end();
      }
    });
  }
}
