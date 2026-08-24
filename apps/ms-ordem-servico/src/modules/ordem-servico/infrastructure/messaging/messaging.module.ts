import { RabbitMQModule } from '@golevelup/nestjs-rabbitmq';
import { Global, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OutboxMessage } from '@trackland/shared/messaging/outbox/outbox-message.entity';
import { MessagingShutdownService } from '@trackland/shared/messaging/messaging-shutdown.service';
import { OutboxPublisherService } from '@trackland/shared/messaging/outbox/outbox-publisher.service';
import { MessagingTopologyService } from './messaging-topology.service';
import { EXCHANGES } from '@trackland/shared/messaging/topology';
import { RetryHelper } from '@trackland/shared/messaging/retry.helper';

@Global()
@Module({
  imports: [
    RabbitMQModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        uri: configService.get<string>('RABBITMQ_URL', 'amqp://guest:guest@localhost:5672'),
        exchanges: [
          { name: EXCHANGES.OS, type: 'topic' },
          { name: EXCHANGES.OS_DLX, type: 'topic' },
          { name: EXCHANGES.OS_DLQ, type: 'topic' },
        ],
        connectionInitOptions: { wait: false },
      }),
      inject: [ConfigService],
    }),
    TypeOrmModule.forFeature([OutboxMessage]),
  ],
  providers: [
    OutboxPublisherService,
    MessagingShutdownService,
    MessagingTopologyService,
    RetryHelper,
  ],
  exports: [
    OutboxPublisherService,
    RetryHelper,
    RabbitMQModule,
  ],
})
export class MessagingModule { }
