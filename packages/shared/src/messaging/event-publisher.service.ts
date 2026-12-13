import { Injectable, Logger, Optional } from '@nestjs/common';
import { AmqpConnection } from '@golevelup/nestjs-rabbitmq';
import { EventEnvelope, EXCHANGES, ROUTING_KEYS } from '@trackland/contracts';
import { MetricService } from '../metrics/metric.service';
import { createEventEnvelope } from './event-envelope';

const MAX_RETRIES = 3;
const RETRY_BASE_DELAY_MS = 500;

export type PublishStatus = 'published' | 'dlq' | 'failed';

export interface PublishResult {
  status: PublishStatus;
  error?: string;
}

/**
 * Publisher genérico de eventos de domínio.
 *
 * - Envelope canônico (eventId/eventType/occurredAt/payload).
 * - Retry com backoff linear (3 tentativas).
 * - Falha definitiva → DLX/DLQ, sem bloquear o request.
 * - Mensagens persistentes.
 * - Retorna o resultado para o outbox decidir o estado da mensagem.
 */
@Injectable()
export class EventPublisher {
  private readonly logger = new Logger(EventPublisher.name);

  constructor(
    private readonly amqp: AmqpConnection,
    @Optional() private readonly metrics?: MetricService,
  ) {}

  private record(evento: string, resultado: 'sucesso' | 'dlq' | 'falha'): void {
    this.metrics
      ?.counter(
        'trackland_eventos_publicados_total',
        'Eventos publicados no broker',
        ['evento', 'resultado'],
      )
      .inc({ evento, resultado });
  }

  async publish<T>(routingKey: string, payload: T): Promise<PublishResult> {
    return this.publishEnvelope(createEventEnvelope(routingKey, payload));
  }

  async publishEnvelope<T>(envelope: EventEnvelope<T>): Promise<PublishResult> {
    const routingKey = envelope.eventType;
    let lastError: unknown;

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      try {
        await this.amqp.publish(EXCHANGES.EVENTS, routingKey, envelope, {
          persistent: true,
        });
        this.record(routingKey, 'sucesso');
        return { status: 'published' };
      } catch (error) {
        lastError = error;
        this.logger.warn(
          `Publicação de '${routingKey}' falhou (tentativa ${attempt}/${MAX_RETRIES})`,
        );
        if (attempt < MAX_RETRIES) {
          await new Promise((resolve) =>
            setTimeout(resolve, RETRY_BASE_DELAY_MS * attempt),
          );
        }
      }
    }

    const message = (lastError as Error)?.message ?? String(lastError);
    this.logger.error(
      `Publicação de '${routingKey}' esgotou retries; encaminhando para DLQ. Causa: ${message}`,
    );
    const dlqOk = await this.sendToDlq(envelope);
    if (dlqOk) {
      this.record(routingKey, 'dlq');
      return { status: 'dlq', error: message };
    }

    this.record(routingKey, 'falha');
    return { status: 'failed', error: message };
  }

  private async sendToDlq(envelope: EventEnvelope): Promise<boolean> {
    try {
      await this.amqp.publish(EXCHANGES.DLX, ROUTING_KEYS.DLQ, envelope, {
        persistent: true,
      });
      return true;
    } catch (error) {
      this.logger.error(
        `Falha ao encaminhar para DLQ: ${(error as Error)?.message ?? error}`,
      );
      return false;
    }
  }
}
