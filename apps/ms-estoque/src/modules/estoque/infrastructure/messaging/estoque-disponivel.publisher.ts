import { AmqpConnection } from '@golevelup/nestjs-rabbitmq';
import { Injectable } from '@nestjs/common';
import { SpanKind } from '@opentelemetry/api';
import { MetricService } from '@trackland/shared/observability/metric.service';
import { TracingService } from '@trackland/shared/observability/tracing.service';
import {
  createEnvelope,
  EstoqueDisponivelData,
  EXCHANGES,
  RK,
} from '@trackland/shared/messaging';

@Injectable()
export class EstoqueDisponivelNovamentePublisher {
  constructor(
    private readonly amqpConnection: AmqpConnection,
    private readonly tracingService: TracingService,
    private readonly metricService: MetricService,
  ) { }

  async publish(ordemServicoId: string | null, dispositivosDisponiveis: string[]): Promise<void> {
    const span = this.tracingService.startSpan('ordem-servico.exchange publish', {
      kind: SpanKind.PRODUCER,
      attributes: {
        'messaging.system': 'rabbitmq',
        'messaging.destination.name': EXCHANGES.OS,
        'messaging.destination.routing_key': RK.ESTOQUE_DISPONIVEL,
      },
    });

    try {
      const data: EstoqueDisponivelData = {
        ordemServicoId: ordemServicoId ?? undefined,
        dispositivosDisponiveis,
      };
      const headers = this.tracingService.injectContext({});

      await this.amqpConnection.publish(
        EXCHANGES.OS,
        RK.ESTOQUE_DISPONIVEL,
        createEnvelope(RK.ESTOQUE_DISPONIVEL, data),
        { persistent: true, headers },
      );

      const counter = this.metricService.getCounter('ms_estoque_eventos_publicados_total', {
        description: 'Total de eventos publicados',
        labelNames: ['evento'],
      });
      counter.inc({ evento: RK.ESTOQUE_DISPONIVEL }, 1);
    } catch (error) {
      span.recordException(error as Error);
      throw error;
    } finally {
      span.end();
    }
  }
}
