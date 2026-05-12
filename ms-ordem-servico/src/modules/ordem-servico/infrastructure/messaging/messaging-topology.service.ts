import { AmqpConnection } from '@golevelup/nestjs-rabbitmq';
import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';

@Injectable()
export class MessagingTopologyService implements OnApplicationBootstrap {
  private readonly logger = new Logger(MessagingTopologyService.name);

  constructor(private readonly amqpConnection: AmqpConnection) { }

  async onApplicationBootstrap() {
    await this.assertDelayQueue();
  }

  private async assertDelayQueue() {
    try {
      const channel = this.amqpConnection.channel;
      // Fila de delay: recebe mensagens da DLX, aplica TTL e depois as devolve à exchange principal
      await channel.assertQueue('os.estoque.events.delay', {
        durable: true,
        arguments: {
          'x-message-ttl': 10000,
          'x-dead-letter-exchange': 'ordem-servico.exchange',
          'x-dead-letter-routing-key': 'estoque.reservado', // fallback; pode ser sobrescrito pela mensagem original
        },
      });
      // Binding para a exchange de DLX com routing key que captura qualquer evento de estoque
      await channel.bindQueue(
        'os.estoque.events.delay',
        'ordem-servico.dlx',
        'estoque.*',
      );
      this.logger.log('Fila de delay os.estoque.events.delay configurada');
    } catch (error) {
      this.logger.error('Erro ao configurar fila de delay', (error as Error).message);
    }
  }
}
