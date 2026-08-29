export const EXCHANGES = {
  EVENTS: 'trackland.events',
} as const;

export const QUEUES = {
  OS_CRIADA: 'os.criada',
  OS_CANCELADA: 'os.cancelada',
  ESTOQUE_RESERVADO: 'estoque.reservado',
  ESTOQUE_INDISPONIVEL: 'estoque.indisponivel',
  DLQ: 'trackland.dlq',
} as const;

export const ROUTING_KEYS = {
  ORDEM_CRIADA: 'ordem.criada',
  ORDEM_CANCELADA: 'ordem.cancelada',
  ESTOQUE_RESERVADO: 'estoque.reservado',
  ESTOQUE_INDISPONIVEL: 'estoque.indisponivel',
} as const;
