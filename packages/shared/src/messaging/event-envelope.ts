import { randomUUID } from 'node:crypto';
import { EventEnvelope } from '@trackland/contracts';
import { currentCorrelationId } from '../correlation/context';

export class InvalidEventEnvelopeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidEventEnvelopeError';
  }
}

/** Cria o envelope canônico de um evento. */
export function createEventEnvelope<T>(
  eventType: string,
  payload: T,
  correlationId?: string,
): EventEnvelope<T> {
  return {
    eventId: randomUUID(),
    eventType,
    occurredAt: new Date().toISOString(),
    ...(correlationId
      ? { correlationId }
      : currentCorrelationId()
        ? { correlationId: currentCorrelationId() }
        : {}),
    payload,
  };
}

/** Valida e devolve o envelope recebido do broker. */
export function unwrapEventEnvelope<T = unknown>(
  message: unknown,
  expectedEventType?: string,
): EventEnvelope<T> {
  if (!message || typeof message !== 'object') {
    throw new InvalidEventEnvelopeError('Mensagem não é um objeto');
  }

  const envelope = message as Partial<EventEnvelope<T>>;
  if (!envelope.eventId || typeof envelope.eventId !== 'string') {
    throw new InvalidEventEnvelopeError('Envelope sem eventId');
  }
  if (!envelope.payload || typeof envelope.payload !== 'object') {
    throw new InvalidEventEnvelopeError('Envelope sem payload');
  }
  if (expectedEventType && envelope.eventType !== expectedEventType) {
    throw new InvalidEventEnvelopeError(
      `eventType inesperado: '${envelope.eventType}' (esperado '${expectedEventType}')`,
    );
  }

  return {
    eventId: envelope.eventId,
    eventType: envelope.eventType ?? expectedEventType ?? 'desconhecido',
    occurredAt: envelope.occurredAt ?? new Date().toISOString(),
    ...(envelope.correlationId
      ? { correlationId: envelope.correlationId }
      : {}),
    ...(envelope.causationId ? { causationId: envelope.causationId } : {}),
    payload: envelope.payload,
  };
}
