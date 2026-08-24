/**
 * ⭐ Fonte única da topologia AMQP do Track Land (Spec 3 §3.1–3.3).
 * Nenhum outro arquivo pode conter literais de exchange/fila/routing key.
 *
 * Regra central (corrige C2): filas de delay NUNCA definem
 * `x-dead-letter-routing-key` — sem esse argumento o RabbitMQ preserva a
 * routing key original da mensagem ao retorná-la.
 */

export const EXCHANGES = {
  /** Eventos de negócio (topic) */
  OS: 'trackland.os',
  /** Dead-letter das filas de consumo → filas .delay */
  OS_DLX: 'trackland.os.dlx',
  /** Terminal pós-esgotamento de retries */
  OS_DLQ: 'trackland.os.dlq',
} as const;

export const QUEUES = {
  /** ms-estoque: consumo de os.criada */
  ESTOQUE_OS_CRIADA: 'estoque.os-criada',
  /** ms-estoque: consumo de os.cancelada */
  ESTOQUE_OS_CANCELADA: 'estoque.os-cancelada',
  ESTOQUE_OS_CRIADA_DELAY: 'estoque.os-criada.delay',
  ESTOQUE_OS_CANCELADA_DELAY: 'estoque.os-cancelada.delay',
  /** ms-ordem-servico: consumo de estoque.* */
  OS_EVENTOS_ESTOQUE: 'os.eventos-estoque',
  OS_EVENTOS_ESTOQUE_DELAY: 'os.eventos-estoque.delay',
  /** DLQ terminal do ms-estoque (bind `estoque.#`) */
  DLQ_ESTOQUE: 'dlq.estoque',
  /** DLQ terminal do ms-ordem-servico (bind `os.#`) — M2 */
  DLQ_ORDEM_SERVICO: 'dlq.ordem-servico',
} as const;

export const RK = {
  OS_CRIADA: 'os.criada',
  OS_CANCELADA: 'os.cancelada', // C1: passa a existir de fato
  ESTOQUE_RESERVADO: 'estoque.reservado',
  ESTOQUE_INDISPONIVEL: 'estoque.indisponivel',
  ESTOQUE_DISPONIVEL: 'estoque.disponivel',
  /** Padrão-curinga de consumo da fila os.eventos-estoque (Spec 3 §3.3) */
  ESTOQUE_WILDCARD: 'estoque.*',
} as const;

/** Parâmetros do protocolo de retry (Spec 3 §3.4) */
export const RETRY = {
  MAX_RETRIES: 3,
  DELAY_TTL_MS: 10_000,
  /** Prefixo que roteia para a DLQ terminal do ms-estoque */
  PREFIX_ESTOQUE: 'estoque.',
  /** Prefixo que roteia para a DLQ terminal do ms-ordem-servico */
  PREFIX_OS: 'os.',
  /** Fallback p/ routing keys fora do domínio conhecido */
  RK_TERMINAL_FALLBACK: 'dead-letter.unknown',
} as const;

/**
 * Routing key usada ao publicar na DLQ terminal.
 * Preserva a rk original quando ela pertence a um dos prefixos conhecidos,
 * garantindo que a mensagem caia na DLQ correta (`estoque.#` ou `os.#`).
 */
export function terminalDlqRoutingKey(originalRoutingKey: string): string {
  if (
    originalRoutingKey.startsWith(RETRY.PREFIX_OS) ||
    originalRoutingKey.startsWith(RETRY.PREFIX_ESTOQUE)
  ) {
    return originalRoutingKey;
  }
  return RETRY.RK_TERMINAL_FALLBACK;
}
