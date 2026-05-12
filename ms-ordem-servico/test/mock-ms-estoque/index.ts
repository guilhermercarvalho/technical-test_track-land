import { RabbitMQModule } from '@golevelup/nestjs-rabbitmq';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { EstoqueMockConfig, EstoqueMockService } from './estoque-mock.service';

export async function createEstoqueMockModule(
  config?: Partial<EstoqueMockConfig>,
): Promise<TestingModule> {
  const module = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({ isGlobal: true }),
      RabbitMQModule.forRootAsync({
        imports: [ConfigModule],
        useFactory: (configService: ConfigService) => ({
          uri: configService.get<string>('RABBITMQ_URL', 'amqp://guest:guest@localhost:5672'),
          exchanges: [{ name: 'ordem-servico.exchange', type: 'topic' }],
          connectionInitOptions: { wait: false, timeout: 10000 },
        }),
        inject: [ConfigService],
      }),
    ],
    providers: [EstoqueMockService],
  }).compile();

  const mockService = module.get<EstoqueMockService>(EstoqueMockService);
  if (config) {
    mockService.configure(config);
  }

  return module;
}

export { EstoqueMockService };
