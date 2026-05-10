jest.mock('@opentelemetry/api', () => {
  const mockContext = {
    setValue: jest.fn(),
    getValue: jest.fn(),
    deleteValue: jest.fn(),
    active: jest.fn(() => mockContext),
    with: jest.fn((_ctx: any, fn: Function) => fn()),
    bind: jest.fn((_ctx: any, target: any) => target),
  };
  const createContextKey = jest.fn((key: string) => key);
  return {
    context: mockContext,
    trace: {
      getTracer: jest.fn(() => ({
        startSpan: jest.fn(() => ({
          setAttribute: jest.fn(),
          end: jest.fn(),
          recordException: jest.fn(),
          spanContext: jest.fn(() => ({ traceId: 'mock-trace', spanId: 'mock-span' })),
        })),
      })),
      getSpan: jest.fn(() => undefined),
      setSpan: jest.fn((ctx: any, _span: any) => ctx),
    },
    SpanKind: { CONSUMER: 'consumer', PRODUCER: 'producer' },
    propagation: {
      inject: jest.fn(),
      extract: jest.fn(() => mockContext),
    },
    createContextKey,
    ROOT_CONTEXT: mockContext,
  };
});

jest.mock('@shared/metrics/metric.service', () => ({
  MetricService: jest.fn().mockImplementation(() => ({
    getCounter: jest.fn(() => ({ inc: jest.fn() })),
    getGauge: jest.fn(() => ({ inc: jest.fn(), dec: jest.fn() })),
    getHistogram: jest.fn(() => ({ observe: jest.fn() })),
  })),
}));

import { AmqpConnection } from '@golevelup/nestjs-rabbitmq';
import { Test, TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MetricService } from '@shared/metrics/metric.service';
import { TracingService } from '@shared/tracing/tracing.service';
import { randomUUID } from 'crypto';
import { DataSource, EntityManager } from 'typeorm';
import { CriarOrdemServicoDto } from '../../application/dto/criar-ordem-servico.dto';
import { EstoqueIndisponivelHandler } from '../../application/handlers/estoque-indisponivel.handler';
import { EstoqueReservadoHandler } from '../../application/handlers/estoque-reservado.handler';
import { AlocarOrdemServicoUseCase } from '../../application/use-cases/alocar-ordem-servico.use-case';
import { CriarOrdemServicoUseCase } from '../../application/use-cases/criar-ordem-servico.use-case';
import { MarcarPendenteEstoqueUseCase } from '../../application/use-cases/marcar-pendente-estoque.use-case';
import { OrdemServico } from '../../domain/entities/ordem-servico.entity';
import { IdempotencyService } from '../../domain/services/idempotency.service';
import { DisponibilidadeEstoqueRecord } from '../persistence/disponibilidade-estoque-record.entity';
import { IdempotencyRecord } from '../persistence/idempotency-record.entity';
import { OrdemServicoRepository } from '../persistence/ordem-servico.repository';
import { OutboxMessage } from '../persistence/outbox-message.entity';
import { StubClienteService } from '../services/stub-cliente.service';
import { StubPerfilMonitoramentoService } from '../services/stub-perfil-monitoramento.service';
import { StubVeiculoService } from '../services/stub-veiculo.service';
import { EstoqueEventConsumer } from './estoque-event.consumer';
import { EstoqueReverificacaoJob } from './estoque-reverificacao.job';
import { EstoqueDisponivelNovamenteHandler } from './handlers/estoque-disponivel-novamente.handler';

describe('Fluxo Completo de Estoque (Integration)', () => {
  let module: TestingModule;
  let consumer: EstoqueEventConsumer;
  let alocarUseCase: AlocarOrdemServicoUseCase;
  let marcarPendenteUseCase: MarcarPendenteEstoqueUseCase;
  let criarUseCase: CriarOrdemServicoUseCase;
  let reverificacaoJob: EstoqueReverificacaoJob;
  let disponibilidadeHandler: EstoqueDisponivelNovamenteHandler;
  let idempotencyService: IdempotencyService;
  let entityManager: EntityManager;
  let amqpMock: jest.Mocked<AmqpConnection>;
  let dataSource: DataSource;

  beforeAll(async () => {
    amqpMock = {
      publish: jest.fn().mockResolvedValue(undefined),
    } as any;

    module = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRoot({
          type: 'postgres',
          url: process.env.DATABASE_URL,
          entities: [OrdemServico, OutboxMessage, IdempotencyRecord, DisponibilidadeEstoqueRecord],
          synchronize: true,
          dropSchema: true,
        }),
        TypeOrmModule.forFeature([OrdemServico, OutboxMessage, IdempotencyRecord, DisponibilidadeEstoqueRecord]),
      ],
      providers: [
        EstoqueEventConsumer,
        AlocarOrdemServicoUseCase,
        MarcarPendenteEstoqueUseCase,
        CriarOrdemServicoUseCase,
        EstoqueReservadoHandler,
        EstoqueIndisponivelHandler,
        EstoqueDisponivelNovamenteHandler,
        EstoqueReverificacaoJob,
        IdempotencyService,
        OrdemServicoRepository,
        { provide: 'IOrdemServicoRepository', useExisting: OrdemServicoRepository },
        { provide: 'IClienteService', useClass: StubClienteService },
        { provide: 'IVeiculoService', useClass: StubVeiculoService },
        { provide: 'IPerfilMonitoramentoService', useClass: StubPerfilMonitoramentoService },
        { provide: AmqpConnection, useValue: amqpMock },
        {
          provide: TracingService,
          useValue: {
            extractContext: jest.fn().mockReturnValue({}),
            startSpan: jest.fn().mockReturnValue({
              setAttribute: jest.fn(),
              end: jest.fn(),
            }),
            getActiveSpan: () => undefined,
            injectContext: jest.fn().mockReturnValue({}),
            withActiveSpan: jest.fn((_name: string, _attrs: any, fn: Function) =>
              fn({ setAttribute: jest.fn(), end: jest.fn() }),
            ),
          },
        },
        {
          provide: MetricService,
          useValue: {
            getCounter: jest.fn().mockReturnValue({ inc: jest.fn() }),
            getGauge: jest.fn().mockReturnValue({ inc: jest.fn(), dec: jest.fn() }),
            getHistogram: jest.fn().mockReturnValue({ observe: jest.fn() }),
          },
        },
      ],
    }).compile();

    consumer = module.get<EstoqueEventConsumer>(EstoqueEventConsumer);
    alocarUseCase = module.get<AlocarOrdemServicoUseCase>(AlocarOrdemServicoUseCase);
    marcarPendenteUseCase = module.get<MarcarPendenteEstoqueUseCase>(MarcarPendenteEstoqueUseCase);
    criarUseCase = module.get<CriarOrdemServicoUseCase>(CriarOrdemServicoUseCase);
    reverificacaoJob = module.get<EstoqueReverificacaoJob>(EstoqueReverificacaoJob);
    disponibilidadeHandler = module.get<EstoqueDisponivelNovamenteHandler>(EstoqueDisponivelNovamenteHandler);
    idempotencyService = module.get<IdempotencyService>(IdempotencyService);
    entityManager = module.get<EntityManager>(EntityManager);
    dataSource = module.get(DataSource);
  });

  afterAll(async () => {
    await module.close();
  });

  beforeEach(async () => {
    jest.clearAllMocks();
  });

  it('deve percorrer o fluxo CRIADA → PENDENTE_ESTOQUE → ALOCADA via consumidor', async () => {
    const dto = new CriarOrdemServicoDto();
    dto.clienteId = randomUUID();
    dto.veiculoId = randomUUID();
    dto.perfilMonitoramentoId = randomUUID();

    const os = await criarUseCase.execute(dto);

    const verifica = await entityManager.findOne(OrdemServico, { where: { id: os.id } });
    console.log('OS existe?', verifica);

    const msgIndisponivel = {
      ordemServicoId: os.id,
      dispositivosFaltantes: ['GPS'],
    };
    const rawIndisponivel = {
      fields: { routingKey: 'estoque.indisponivel' },
      properties: { headers: {} },
    };
    await consumer.handleEstoqueEvent(msgIndisponivel, rawIndisponivel);

    let osAtualizada = await entityManager.findOne(OrdemServico, { where: { id: os.id } });
    expect(osAtualizada!.status).toBe('PENDENTE_ESTOQUE');

    const msgReservado = {
      ordemServicoId: os.id,
      dispositivosReservados: ['GPS'],
    };
    const rawReservado = {
      fields: { routingKey: 'estoque.reservado' },
      properties: { headers: {} },
    };
    await consumer.handleEstoqueEvent(msgReservado, rawReservado);

    osAtualizada = await entityManager.findOne(OrdemServico, { where: { id: os.id } });
    expect(osAtualizada!.status).toBe('ALOCADA');
  });

  it('deve ignorar evento duplicado (idempotência) no consumo', async () => {
    const os = new OrdemServico();
    os.id = randomUUID();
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

    await consumer.handleEstoqueEvent(msg, raw);
    await consumer.handleEstoqueEvent(msg, raw);

    const osAtualizada = await entityManager.findOne(OrdemServico, { where: { id: os.id } });
    expect(osAtualizada!.status).toBe('ALOCADA');
  });

  it('deve disparar re‑verificação apenas se houver disponibilidade recente', async () => {
    const os1 = new OrdemServico();
    os1.id = randomUUID();
    os1.clienteId = randomUUID();
    os1.veiculoId = randomUUID();
    os1.perfilMonitoramentoId = randomUUID();
    os1.status = 'PENDENTE_ESTOQUE' as any;
    await entityManager.save(os1);

    const os2 = new OrdemServico();
    os2.id = randomUUID();
    os2.clienteId = randomUUID();
    os2.veiculoId = randomUUID();
    os2.perfilMonitoramentoId = randomUUID();
    os2.status = 'PENDENTE_ESTOQUE' as any;
    await entityManager.save(os2);

    await disponibilidadeHandler.handle({ aggregateId: os1.id } as any);
    await reverificacaoJob.verificarPendentes();

    const calls = amqpMock.publish.mock.calls;
    const republicados = calls.filter(call => call[0] === 'ordem-servico.exchange' && call[1] === 'os.criada');
    expect(republicados.length).toBe(1);
    expect((republicados[0][2] as any).aggregateId).toBe(os1.id);
  });
});
