import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { AmqpConnection } from '@golevelup/nestjs-rabbitmq';
import { EXCHANGES, QUEUES } from '@trackland/contracts';

const DLQ_BINDING = '#';

/**
 * Declara a fila de dead-letter e a liga ao DLX.
 *
 * Binding '#': captura tanto mensagens dead-lettered automaticamente pelo
 * Rabbit (que preservam a routing key original) quanto as publicadas
 * manualmente com a routing key `dlq`.
 */
@Injectable()
export class DlqDeclarator implements OnApplicationBootstrap {
  private readonly logger = new Logger(DlqDeclarator.name);

  constructor(private readonly amqp: AmqpConnection) {}

  async onApplicationBootstrap(): Promise<void> {
    try {
      await this.amqp.channel.assertQueue(QUEUES.DLQ, { durable: true });
      await this.amqp.channel.bindQueue(QUEUES.DLQ, EXCHANGES.DLX, DLQ_BINDING);
      this.logger.log(
        `${QUEUES.DLQ} -> ${EXCHANGES.DLX} (${DLQ_BINDING}) declarada`,
      );
    } catch (error) {
      this.logger.error(
        `Falha ao declarar DLQ: ${(error as Error)?.message ?? error}`,
      );
    }
  }
}
