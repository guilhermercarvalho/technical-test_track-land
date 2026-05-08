import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as amqplib from 'amqplib';
import { ChannelModel, Channel } from 'amqplib';

@Injectable()
export class RabbitMQService implements OnModuleInit, OnModuleDestroy {
  private connection: ChannelModel | null = null;

  constructor(private readonly configService: ConfigService) { }

  async onModuleInit() {
    const url = this.configService.get<string>('RABBITMQ_URL', 'amqp://guest:guest@localhost:5672');
    this.connection = await amqplib.connect(url);
    console.log('RabbitMQ conectado com sucesso');
  }

  async createChannel(): Promise<Channel> {
    if (!this.connection) {
      throw new Error('RabbitMQ não está conectado. Execute onModuleInit primeiro.');
    }

    return this.connection.createChannel();
  }

  getConnection(): ChannelModel | null {
    return this.connection;
  }

  async onModuleDestroy() {
    if (this.connection) {
      await this.connection.close();
      console.log('Conexão com RabbitMQ fechada com sucesso');
    }
  }
}
