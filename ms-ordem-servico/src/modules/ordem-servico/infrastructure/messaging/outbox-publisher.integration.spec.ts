import { Test, TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AmqpConnection } from '@golevelup/nestjs-rabbitmq';
import { OutboxPublisherService } from './outbox-publisher.service';
import { OutboxMessage, OutboxStatus } from '../persistence/outbox-message.entity';
import { EntityManager } from 'typeorm';

describe('OutboxPublisherService (Integration - Concorrência com SKIP LOCKED)', () => {
  let module: TestingModule;
  let service1: OutboxPublisherService;
  let service2: OutboxPublisherService;
  let entityManager: EntityManager;
  let amqpMock: jest.Mocked<AmqpConnection>;

  beforeAll(async () => {
    amqpMock = {
      publish: jest.fn().mockResolvedValue(undefined),
    } as any;

    module = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRoot({
          type: 'postgres',
          url:
            process.env.DATABASE_URL ||
            'postgresql://postgres:postgres@db:5432/postgres?schema=public',
          entities: [OutboxMessage],
          synchronize: true,
          dropSchema: true,
        }),
        TypeOrmModule.forFeature([OutboxMessage]),
      ],
      providers: [
        OutboxPublisherService,
        { provide: AmqpConnection, useValue: amqpMock },
      ],
    }).compile();

    service1 = module.get<OutboxPublisherService>(OutboxPublisherService);
    service2 = module.get<OutboxPublisherService>(OutboxPublisherService);
    entityManager = module.get<EntityManager>(EntityManager);
  });

  afterAll(async () => {
    await module.close();
  });

  beforeEach(async () => {
    // Limpa a tabela antes de cada teste
    await entityManager.clear(OutboxMessage);

    // Insere 6 mensagens pendentes, sem definir o id (o TypeORM gera UUIDs)
    const messages = Array.from({ length: 6 }, (_, i) => {
      const msg = new OutboxMessage();
      msg.type = 'OrdemServicoCriada';
      msg.payload = { aggregateId: `agg-${i}` };
      msg.status = OutboxStatus.PENDING;
      return msg;
    });
    await entityManager.save(messages);
    jest.clearAllMocks();
  });

  it('deve processar mensagens sem duplicação quando dois workers concorrem', async () => {
    // Executa as duas chamadas concorrentes
    await Promise.all([
      service1.publishPendingMessages(),
      service2.publishPendingMessages(),
    ]);

    // Todas as mensagens devem ter sido publicadas (status = published)
    const allMessages = await entityManager.find(OutboxMessage);
    expect(allMessages.every(m => m.status === OutboxStatus.PUBLISHED)).toBe(true);

    // O publisher deve ter sido chamado exatamente 6 vezes
    expect(amqpMock.publish).toHaveBeenCalledTimes(6);

    // Verifica que cada aggregateId foi publicado exatamente uma vez
    const publishedAggregateIds = amqpMock.publish.mock.calls.map(
      call => (call[2] as any).aggregateId,
    );
    expect(publishedAggregateIds).toHaveLength(6);
    expect(new Set(publishedAggregateIds).size).toBe(6);
  });
});
