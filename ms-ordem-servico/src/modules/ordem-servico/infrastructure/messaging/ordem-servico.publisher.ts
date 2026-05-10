import { AmqpConnection } from '@golevelup/nestjs-rabbitmq';
import { Injectable } from '@nestjs/common';
import { SpanKind } from '@opentelemetry/api';
import { TracingService } from '@shared/tracing/tracing.service';

/**
 * Publicador de eventos de Ordem de Serviço.
 *
 * A confiabilidade de entrega é garantida pelo padrão Outbox:
 * - As mensagens são persistidas na tabela `outbox_message` na mesma transação da OS.
 * - O `OutboxPublisherService` publica as mensagens pendentes periodicamente usando `persistent: true`.
 * - A idempotência nos consumidores lida com possíveis duplicatas.
 *
 * Portanto, este publisher não implementa confirmação síncrona (publisher confirm) —
 * a entrega eventual é assegurada pelo Outbox.
 */
@Injectable()
export class OrdemServicoPublisher {
  constructor(
    private readonly amqpConnection: AmqpConnection,
    private readonly tracingService: TracingService,
  ) { }

  async publicarOrdemServicoCriada(payload: {
    aggregateId: string;
    clienteId: string;
    veiculoId: string;
    perfilMonitoramentoId: string;
  }): Promise<void> {
    const span = this.tracingService.startSpan('ordem-servico.exchange publish', {
      kind: SpanKind.PRODUCER,
      attributes: {
        'messaging.system': 'rabbitmq',
        'messaging.destination.name': 'ordem-servico.exchange',
        'messaging.operation': 'publish',
      }
    })

    try {
      const headers = this.tracingService.injectContext({});
      await this.amqpConnection.publish(
        'ordem-servico.exchange',
        'os.criada',
        payload,
        { persistent: true, headers },
      );
    } finally {
      span.end();
    }
  }
}
