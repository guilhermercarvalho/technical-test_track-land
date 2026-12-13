import { DynamicModule, Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RabbitMQModule } from '@golevelup/nestjs-rabbitmq';
import { EXCHANGES } from '@trackland/contracts';
import { DlqDeclarator } from './dlq-declarator';
import { EventPublisher } from './event-publisher.service';
import { IdempotencyModule } from './idempotency/idempotency.module';

/**
 * Módulo global de mensageria: conexão AMQP, publisher, DLQ e idempotência.
 *
 * Os serviços importam apenas `MessagingModule.forRoot()` e têm acesso a
 * `AmqpConnection`, `EventPublisher` e `IdempotencyService` em qualquer
 * módulo, sem duplicar configuração de exchange/canal.
 */
@Global()
@Module({})
export class MessagingModule {
  static forRoot(): DynamicModule {
    return {
      global: true,
      module: MessagingModule,
      imports: [
        IdempotencyModule,
        RabbitMQModule.forRootAsync({
          inject: [ConfigService],
          useFactory: (config: ConfigService) => ({
            uri:
              config.get<string>('RABBITMQ_URL') ??
              'amqp://dev:dev-pass@localhost:5672',
            exchanges: [
              { name: EXCHANGES.EVENTS, type: 'topic' },
              { name: EXCHANGES.DLX, type: 'topic' },
            ],
            connectionInitOptions: { wait: false },
            channels: { default: { prefetchCount: 15, default: true } },
            enableControllerDiscovery: true,
          }),
        }),
      ],
      providers: [EventPublisher, DlqDeclarator],
      exports: [RabbitMQModule, EventPublisher, IdempotencyModule],
    };
  }
}
