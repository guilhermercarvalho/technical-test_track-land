/**
 * Topologia de mensageria compartilhada entre os microsserviços.
 *
 * Exchange único de eventos (topic) + exchange de dead-letter (DLX).
 * Cada serviço declara as filas que consome; a DLQ é declarada por todos
 * (idempotente no RabbitMQ) para que mensagens mortas nunca sejam descartadas.
 */
export const EXCHANGES = {
  EVENTS: 'trackland.events',
  DLX: 'trackland.dlx',
} as const;

/** Filas duráveis. O prefixo indica o serviço que consome. */
export const QUEUES = {
  /** ms-estoque consome OS criada/cancelada */
  ESTOQUE_ORDEM_CRIADA: 'estoque.ordem.criada',
  ESTOQUE_ORDEM_CANCELADA: 'estoque.ordem.cancelada',
  /** ms-ordem-servico consome respostas do estoque */
  ORDEM_ESTOQUE_RESERVADO: 'ordem.estoque.reservado',
  ORDEM_ESTOQUE_INDISPONIVEL: 'ordem.estoque.indisponivel',
  /** Dead-letter queue compartilhada */
  DLQ: 'trackland.dlq',
} as const;

export const ROUTING_KEYS = {
  ORDEM_CRIADA: 'ordem.criada',
  ORDEM_CANCELADA: 'ordem.cancelada',
  ESTOQUE_RESERVADO: 'estoque.reservado',
  ESTOQUE_INDISPONIVEL: 'estoque.indisponivel',
  DLQ: 'dlq',
} as const;

export type RoutingKey = (typeof ROUTING_KEYS)[keyof typeof ROUTING_KEYS];

/** Envelope canônico de todas as mensagens publicadas no exchange de eventos. */
export interface EventEnvelope<T = unknown> {
  eventId: string;
  eventType: string;
  occurredAt: string;
  /** Correlação ponta a ponta (HTTP request, trace, etc.). */
  correlationId?: string;
  /** Evento que causou este (para cadeias de eventos). */
  causationId?: string;
  payload: T;
}
