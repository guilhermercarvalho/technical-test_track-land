import { Global, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { RabbitMQModule } from '@golevelup/nestjs-rabbitmq';
import { MessagingTopologyService } from './messaging-topology.service';
import { MessagingShutdownService } from '@trackland/shared/messaging/messaging-shutdown.service';
import { EstoquePublisher } from './estoque.publisher';
import { EstoqueDisponivelNovamentePublisher } from './estoque-disponivel.publisher';
import { OrdemServicoCriadaConsumer } from './consumers/ordem-servico-criada.consumer';
import { OrdemServicoCanceladaConsumer } from './consumers/ordem-servico-cancelada.consumer';
import { RetryHelper } from '@trackland/shared/messaging/retry.helper';
import { EXCHANGES } from '@trackland/shared/messaging/topology';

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
        connectionInitOptions: { wait: false, timeout: 10000 },
      }),
      inject: [ConfigService],
    }),
  ],
  providers: [
    MessagingTopologyService,
    MessagingShutdownService,
    EstoquePublisher,
    EstoqueDisponivelNovamentePublisher,
    RetryHelper,
  ],
  exports: [
    EstoquePublisher,
    EstoqueDisponivelNovamentePublisher,
    RetryHelper,
    RabbitMQModule
  ],
})
export class MessagingModule {}
