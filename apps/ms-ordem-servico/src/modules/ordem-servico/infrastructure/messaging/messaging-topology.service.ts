import { AmqpConnection } from '@golevelup/nestjs-rabbitmq';
import { Injectable } from '@nestjs/common';
import { EXCHANGES, QUEUES, RETRY, RK } from '@trackland/shared/messaging';

/**
 * Topologia declarada no boot (Spec 3 §3.2/§3.3) — ms-ordem-servico.
 * - Filas principais → DLX em rejeição;
 * - Fila .delay SEM x-dead-letter-routing-key (C2);
 * - DLQs terminais declaradas por ambos os serviços (M2).
 */
@Injectable()
export class MessagingTopologyService {
  constructor(private readonly amqpConnection: AmqpConnection) {}

  async setupTopology(): Promise<void> {
    const channel = this.amqpConnection.channel;

    // Filas principais
    await channel.assertQueue(QUEUES.ESTOQUE_OS_CRIADA, {
      durable: true,
      deadLetterExchange: EXCHANGES.OS_DLX,
    });
    await channel.assertQueue(QUEUES.ESTOQUE_OS_CANCELADA, {
      durable: true,
      deadLetterExchange: EXCHANGES.OS_DLX,
    });
    await channel.assertQueue(QUEUES.OS_EVENTOS_ESTOQUE, {
      durable: true,
      deadLetterExchange: EXCHANGES.OS_DLX,
    });

    // ⭐ C2: delay sem deadLetterRoutingKey — rk original preservada
    await channel.assertQueue(QUEUES.OS_EVENTOS_ESTOQUE_DELAY, {
      durable: true,
      arguments: {
        'x-message-ttl': RETRY.DELAY_TTL_MS,
        'x-dead-letter-exchange': EXCHANGES.OS,
      },
    });
    await channel.assertQueue(QUEUES.ESTOQUE_OS_CRIADA_DELAY, {
      durable: true,
      arguments: {
        'x-message-ttl': RETRY.DELAY_TTL_MS,
        'x-dead-letter-exchange': EXCHANGES.OS,
      },
    });
    await channel.assertQueue(QUEUES.ESTOQUE_OS_CANCELADA_DELAY, {
      durable: true,
      arguments: {
        'x-message-ttl': RETRY.DELAY_TTL_MS,
        'x-dead-letter-exchange': EXCHANGES.OS,
      },
    });

    // M2: DLQs terminais declaradas por ambos os serviços
    await channel.assertQueue(QUEUES.DLQ_ESTOQUE, { durable: true });
    await channel.assertQueue(QUEUES.DLQ_ORDEM_SERVICO, { durable: true });

    // Bindings principais
    await channel.bindQueue(QUEUES.ESTOQUE_OS_CRIADA, EXCHANGES.OS, RK.OS_CRIADA);
    await channel.bindQueue(QUEUES.ESTOQUE_OS_CANCELADA, EXCHANGES.OS, RK.OS_CANCELADA);
    await channel.bindQueue(QUEUES.OS_EVENTOS_ESTOQUE, EXCHANGES.OS, RK.ESTOQUE_WILDCARD);

    // Bindings de retry (DLX → delay)
    await channel.bindQueue(QUEUES.OS_EVENTOS_ESTOQUE_DELAY, EXCHANGES.OS_DLX, 'estoque.#');
    await channel.bindQueue(QUEUES.ESTOQUE_OS_CRIADA_DELAY, EXCHANGES.OS_DLX, RK.OS_CRIADA);
    await channel.bindQueue(QUEUES.ESTOQUE_OS_CANCELADA_DELAY, EXCHANGES.OS_DLX, RK.OS_CANCELADA);

    // ⭐ C5: bindings curinga nas DLQs terminais
    await channel.bindQueue(QUEUES.DLQ_ESTOQUE, EXCHANGES.OS_DLQ, 'estoque.#');
    await channel.bindQueue(QUEUES.DLQ_ORDEM_SERVICO, EXCHANGES.OS_DLQ, 'os.#');
  }
}
