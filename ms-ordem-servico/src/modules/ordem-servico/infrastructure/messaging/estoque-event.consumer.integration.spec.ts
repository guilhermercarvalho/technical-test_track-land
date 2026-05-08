import { AmqpConnection } from '@golevelup/nestjs-rabbitmq';
import { Test, TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { EntityManager } from 'typeorm';
import { EstoqueIndisponivelHandler } from '../../application/handlers/estoque-indisponivel.handler';
import { EstoqueReservadoHandler } from '../../application/handlers/estoque-reservado.handler';
import { OrdemServico } from '../../domain/entities/ordem-servico.entity';
import { IdempotencyService } from '../../domain/services/idempotency.service';
import { IdempotencyRecord } from '../persistence/idempotency-record.entity';
import { OrdemServicoRepository } from '../persistence/ordem-servico.repository';
import { OutboxMessage } from '../persistence/outbox-message.entity';
import { EstoqueEventConsumer } from './estoque-event.consumer';

describe('EstoqueEventConsumer (Integration - Fluxo completo)', () => {
  let consumer: EstoqueEventConsumer;
  let amqpMock: jest.Mocked<AmqpConnection>;
  let idempotencyService: IdempotencyService;
  let entityManager: EntityManager;
  let reservadoHandlerMock: jest.Mocked<EstoqueReservadoHandler>;
  let indisponivelHandlerMock: jest.Mocked<EstoqueIndisponivelHandler>;
  let module: TestingModule;

  beforeAll(async () => {
    amqpMock = {
      publish: jest.fn().mockResolvedValue(undefined),
    } as any;

    reservadoHandlerMock = {
      handle: jest.fn(),
    } as any;

    indisponivelHandlerMock = {
      handle: jest.fn(),
    } as any;

    module = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRoot({
          type: 'postgres',
          url:
            process.env.DATABASE_URL ||
            'postgresql://postgres:postgres@db:5432/postgres?schema=public',
          entities: [OrdemServico, OutboxMessage, IdempotencyRecord],
          synchronize: true,
          dropSchema: true,
        }),
        TypeOrmModule.forFeature([OrdemServico, OutboxMessage, IdempotencyRecord]),
      ],
      providers: [
        EstoqueEventConsumer,
        { provide: EstoqueReservadoHandler, useValue: reservadoHandlerMock },
        { provide: EstoqueIndisponivelHandler, useValue: indisponivelHandlerMock },
        IdempotencyService,
        OrdemServicoRepository,
        { provide: 'IOrdemServicoRepository', useExisting: OrdemServicoRepository },
        { provide: AmqpConnection, useValue: amqpMock },
      ],
    }).compile();

    consumer = module.get<EstoqueEventConsumer>(EstoqueEventConsumer);
    idempotencyService = module.get<IdempotencyService>(IdempotencyService);
    entityManager = module.get<EntityManager>(EntityManager);

    // Garante a existência da tabela antes de qualquer teste
    await entityManager.query(`
      CREATE TABLE IF NOT EXISTS "idempotency_records" (
        "id" uuid NOT NULL,
        "eventType" character varying NOT NULL,
        "aggregateId" character varying NOT NULL,
        "processedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_9ae4e93699362b0d4e3da3dd1c2" PRIMARY KEY ("id")
      )
    `);
  });

  afterAll(async () => {
    await module.close();
  });

  beforeEach(async () => {
    await entityManager.clear(IdempotencyRecord);
    await entityManager.clear(OrdemServico);
    jest.clearAllMocks();
  });

  it('deve processar evento EstoqueReservado com sucesso', async () => {
    const os = new OrdemServico();
    os.clienteId = randomUUID();
    os.veiculoId = randomUUID();
    os.perfilMonitoramentoId = randomUUID();
    await entityManager.save(os);

    reservadoHandlerMock.handle.mockResolvedValueOnce(undefined);

    const msg = {
      ordemServicoId: os.id,
      dispositivosReservados: ['GPS', 'Temperatura'],
    };
    const raw = {
      fields: { routingKey: 'estoque.reservado' },
      properties: { headers: {} },
    };

    await consumer.handleEstoqueEvent(msg, raw);

    expect(reservadoHandlerMock.handle).toHaveBeenCalledWith(
      expect.objectContaining({ ordemServicoId: os.id }),
    );
    const key = await idempotencyService.isDuplicate('estoque.reservado', os.id);
    expect(key).toBe(true);
  });

  it('deve rejeitar mensagem inválida sem reencaminhar', async () => {
    const msg = {};
    const raw = {
      fields: { routingKey: 'estoque.reservado' },
      properties: { headers: {} },
    };

    await expect(consumer.handleEstoqueEvent(msg, raw)).rejects.toMatchObject({
      _requeue: false,
    });
    expect(amqpMock.publish).not.toHaveBeenCalled();
  });

  it('deve reencaminhar para retry na primeira falha', async () => {
    reservadoHandlerMock.handle.mockRejectedValueOnce(new Error('DB down'));

    const os = new OrdemServico();
    os.clienteId = randomUUID();
    os.veiculoId = randomUUID();
    os.perfilMonitoramentoId = randomUUID();
    await entityManager.save(os);

    const msg = {
      ordemServicoId: os.id,
      dispositivosReservados: ['GPS'],
    };
    const raw = {
      fields: { routingKey: 'estoque.reservado' },
      properties: { headers: {} },
    };

    await expect(consumer.handleEstoqueEvent(msg, raw)).rejects.toMatchObject({
      _requeue: true,
    });
    const key = await idempotencyService.isDuplicate('estoque.reservado', os.id);
    expect(key).toBe(false);
  });

  it('deve enviar para DLQ terminal após 3 falhas', async () => {
    reservadoHandlerMock.handle.mockRejectedValueOnce(new Error('DB down'));

    const os = new OrdemServico();
    os.clienteId = randomUUID();
    os.veiculoId = randomUUID();
    os.perfilMonitoramentoId = randomUUID();
    await entityManager.save(os);

    const headers = {
      'x-death': [
        { queue: 'os.estoque.events', count: 2 },
        { queue: 'outra-fila', count: 1 },
      ],
    };
    const msg = {
      ordemServicoId: os.id,
      dispositivosReservados: ['GPS'],
    };
    const raw = {
      fields: { routingKey: 'estoque.reservado' },
      properties: { headers },
    };

    await expect(consumer.handleEstoqueEvent(msg, raw)).rejects.toMatchObject({
      _requeue: false,
    });

    expect(amqpMock.publish).toHaveBeenCalledWith(
      'ordem-servico.final-dlx',
      'os.dlq',
      expect.objectContaining({
        originalMessage: expect.any(Object),
        error: expect.stringContaining('DB down'),
        routingKey: 'estoque.reservado',
      }),
      { persistent: true },
    );
  });

  it('deve ignorar evento duplicado', async () => {
    const osId = randomUUID();
    await idempotencyService.markAsProcessed('estoque.reservado', osId);

    const msg = { ordemServicoId: osId, dispositivosReservados: [] };
    const raw = {
      fields: { routingKey: 'estoque.reservado' },
      properties: { headers: {} },
    };

    await consumer.handleEstoqueEvent(msg, raw);
    expect(reservadoHandlerMock.handle).not.toHaveBeenCalled();
  });
});
