import { AmqpConnection } from '@golevelup/nestjs-rabbitmq';
import { Injectable } from '@nestjs/common';
import { SpanKind } from '@opentelemetry/api';
import { MetricService } from '@trackland/shared/observability/metric.service';
import { TracingService } from '@trackland/shared/observability/tracing.service';
import { createEnvelope, EXCHANGES, RK } from '@trackland/shared/messaging';

/** Motivo canônico de indisponibilidade (Spec 5 §5.1/C3) */
export type MotivoIndisponivel = 'ESTOQUE_INSUFICIENTE' | 'PERFIL_NAO_MAPEADO';

@Injectable()
export class EstoquePublisher {
  constructor(
    private readonly amqpConnection: AmqpConnection,
    private readonly tracingService: TracingService,
    private readonly metricService: MetricService,
  ) { }

  async publishReservado(
    ordemServicoId: string,
    dispositivos: { numeroSerie: string; tipo: string }[],
  ): Promise<void> {
    const span = this.tracingService.startSpan('ordem-servico.exchange publish', {
      kind: SpanKind.PRODUCER,
      attributes: {
        'messaging.system': 'rabbitmq',
        'messaging.destination.name': EXCHANGES.OS,
        'messaging.destination.routing_key': RK.ESTOQUE_RESERVADO,
        'ordem_servico.id': ordemServicoId,
        'dispositivos_afetados': dispositivos.map((d) => d.numeroSerie),
      },
    });

    try {
      const headers = this.tracingService.injectContext({});

      await this.amqpConnection.publish(
        EXCHANGES.OS,
        RK.ESTOQUE_RESERVADO,
        createEnvelope(RK.ESTOQUE_RESERVADO, {
          ordemServicoId,
          dispositivosReservados: dispositivos,
        }),
        { persistent: true, headers },
      );

      const counter = this.metricService.getCounter('ms_estoque_eventos_publicados_total', {
        description: 'Total de eventos publicados',
        labelNames: ['evento'],
      });
      counter.inc({ evento: RK.ESTOQUE_RESERVADO }, 1);
    } catch (error) {
      span.recordException(error as Error);
      throw error;
    } finally {
      span.end();
    }
  }

  /** ⭐ C3: motivo explícito — PERFIL_NAO_MAPEADO não é mais falha técnica */
  async publishIndisponivel(
    ordemServicoId: string,
    dispositivosFaltantes: string[],
    motivo: MotivoIndisponivel = 'ESTOQUE_INSUFICIENTE',
  ): Promise<void> {
    const span = this.tracingService.startSpan('ordem-servico.exchange publish', {
      kind: SpanKind.PRODUCER,
      attributes: {
        'messaging.system': 'rabbitmq',
        'messaging.destination.name': EXCHANGES.OS,
        'messaging.destination.routing_key': RK.ESTOQUE_INDISPONIVEL,
        'ordem_servico.id': ordemServicoId,
        motivo,
        'dispositivos_faltantes': dispositivosFaltantes,
      },
    });

    try {
      const headers = this.tracingService.injectContext({});

      await this.amqpConnection.publish(
        EXCHANGES.OS,
        RK.ESTOQUE_INDISPONIVEL,
        createEnvelope(RK.ESTOQUE_INDISPONIVEL, {
          ordemServicoId,
          motivo,
          dispositivosFaltantes,
        }),
        { persistent: true, headers },
      );

      const counter = this.metricService.getCounter('ms_estoque_eventos_publicados_total', {
        description: 'Total de eventos publicados',
        labelNames: ['evento'],
      });
      counter.inc({ evento: RK.ESTOQUE_INDISPONIVEL }, 1);
    } catch (error) {
      span.recordException(error as Error);
      throw error;
    } finally {
      span.end();
    }
  }
}
