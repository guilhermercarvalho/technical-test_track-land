import { Injectable, OnApplicationShutdown, Logger } from '@nestjs/common';
import { AmqpConnection } from '@golevelup/nestjs-rabbitmq';

@Injectable()
export class MessagingShutdownService implements OnApplicationShutdown {
  private readonly logger = new Logger(MessagingShutdownService.name);

  constructor(private readonly amqpConnection: AmqpConnection) {}

  async onApplicationShutdown(signal?: string) {
    this.logger.log(`Recebido sinal ${signal}. Fechando conexão AMQP...`);
    try {
      if (this.amqpConnection.connected) {
        await this.amqpConnection.close();
        this.logger.log('Conexão RabbitMQ fechada com sucesso.');
      }
    } catch (error) {
      this.logger.error(`Erro ao fechar conexão RabbitMQ: ${(error as Error).message}`);
    }
  }
}
