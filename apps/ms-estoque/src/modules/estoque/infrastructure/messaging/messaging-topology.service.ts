import { AmqpConnection } from '@golevelup/nestjs-rabbitmq';
import { Injectable } from '@nestjs/common';
import { EXCHANGES, QUEUES, RETRY, RK } from '@trackland/shared/messaging/topology';

/**
 * Topologia declarada no boot (Spec 3 §3.2/§3.3):
 * - Filas principais → DLX em rejeição;
 * - Filas .delay SEM x-dead-letter-routing-key (C2) → devolvem a mensagem
 *   para o exchange principal com a MESMA routing key após o TTL;
 * - DLQs terminais declaradas por ambos os serviços (M2).
 */
@Injectable()
export class MessagingTopologyService {
  constructor(private readonly amqpConnection: AmqpConnection) {}

  async setupTopology(): Promise<void> {
    const channel = this.amqpConnection.channel;

    await channel.assertQueue(QUEUES.ESTOQUE_OS_CRIADA, {
      durable: true,
      deadLetterExchange: EXCHANGES.OS_DLX,
    });
    await channel.assertQueue(QUEUES.ESTOQUE_OS_CANCELADA, {
      durable: true,
      deadLetterExchange: EXCHANGES.OS_DLX,
    });

    // ⭐ C2: sem deadLetterRoutingKey — preserva a routing key original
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

    // Bindings das filas principais
    await channel.bindQueue(QUEUES.ESTOQUE_OS_CRIADA, EXCHANGES.OS, RK.OS_CRIADA);
    await channel.bindQueue(QUEUES.ESTOQUE_OS_CANCELADA, EXCHANGES.OS, RK.OS_CANCELADA);

    // Bindings de retry (DLX → delay; retorno automático via TTL)
    await channel.bindQueue(QUEUES.ESTOQUE_OS_CRIADA_DELAY, EXCHANGES.OS_DLX, RK.OS_CRIADA);
    await channel.bindQueue(QUEUES.ESTOQUE_OS_CANCELADA_DELAY, EXCHANGES.OS_DLX, RK.OS_CANCELADA);

    // ⭐ C5: bindings curinga nas DLQs terminais
    await channel.bindQueue(QUEUES.DLQ_ESTOQUE, EXCHANGES.OS_DLQ, 'estoque.#');
    await channel.bindQueue(QUEUES.DLQ_ORDEM_SERVICO, EXCHANGES.OS_DLQ, 'os.#');
  }
}
