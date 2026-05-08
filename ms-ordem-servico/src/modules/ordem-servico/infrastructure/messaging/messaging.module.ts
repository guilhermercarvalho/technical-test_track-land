import { RabbitMQModule } from '@golevelup/nestjs-rabbitmq';
import { Global, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OutboxMessage } from '../persistence/outbox-message.entity';
import { OrdemServicoPublisher } from './ordem-servico.publisher';
import { OutboxPublisherService } from './outbox-publisher.service';
import { MessagingShutdownService } from './messaging-shutdown.service';

@Global()
@Module({
  imports: [
    RabbitMQModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        uri: configService.get<string>('RABBITMQ_URL', 'amqp://guest:guest@localhost:5672'),
        exchanges: [
          { name: 'ordem-servico.exchange', type: 'topic' },
          { name: 'ordem-servico.dlx', type: 'topic' },
          { name: 'ordem-servico.final-dlx', type: 'topic' },
        ],
        connectionInitOptions: { wait: false },
      }),
      inject: [ConfigService],
    }),
    TypeOrmModule.forFeature([OutboxMessage]),
  ],
  providers: [
    OrdemServicoPublisher,
    OutboxPublisherService,
    MessagingShutdownService,
  ],
  exports: [
    OrdemServicoPublisher,
    OutboxPublisherService,
    RabbitMQModule
  ],
})
export class MessagingModule { }
