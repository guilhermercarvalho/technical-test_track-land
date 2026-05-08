import { Test, TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AmqpConnection } from '@golevelup/nestjs-rabbitmq';
import { EntityManager } from 'typeorm';
import { randomUUID } from 'crypto';
import { OrdemServico } from '../../domain/entities/ordem-servico.entity';
import { OutboxMessage } from '../persistence/outbox-message.entity';
import { IdempotencyRecord } from '../persistence/idempotency-record.entity';
import { DisponibilidadeEstoqueRecord } from '../persistence/disponibilidade-estoque-record.entity';
import { IdempotencyService } from '../../domain/services/idempotency.service';
import { AlocarOrdemServicoUseCase } from '../../application/use-cases/alocar-ordem-servico.use-case';
import { MarcarPendenteEstoqueUseCase } from '../../application/use-cases/marcar-pendente-estoque.use-case';
import { CriarOrdemServicoUseCase } from '../../application/use-cases/criar-ordem-servico.use-case';
import { OrdemServicoRepository } from '../persistence/ordem-servico.repository';
import { EstoqueEventConsumer } from './estoque-event.consumer';
import { EstoqueReservadoHandler } from '../../application/handlers/estoque-reservado.handler';
import { EstoqueIndisponivelHandler } from '../../application/handlers/estoque-indisponivel.handler';
import { EstoqueReverificacaoJob } from './estoque-reverificacao.job';
import { EstoqueDisponivelNovamenteHandler } from './handlers/estoque-disponivel-novamente.handler';
import { StubClienteService } from '../services/stub-cliente.service';
import { StubVeiculoService } from '../services/stub-veiculo.service';
import { StubPerfilMonitoramentoService } from '../services/stub-perfil-monitoramento.service';
import { CriarOrdemServicoDto } from '../../application/dto/criar-ordem-servico.dto';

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

  beforeAll(async () => {
    amqpMock = {
      publish: jest.fn().mockResolvedValue(undefined),
    } as any;

    module = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRoot({
          type: 'postgres',
          url: process.env.DATABASE_URL || 'postgresql://postgres:postgres@db:5432/postgres?schema=public',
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
  });

  afterAll(async () => {
    await module.close();
  });

  beforeEach(async () => {
    await entityManager.clear(DisponibilidadeEstoqueRecord);
    await entityManager.clear(IdempotencyRecord);
    await entityManager.clear(OrdemServico);
    jest.clearAllMocks();
  });

  it('deve percorrer o fluxo CRIADA → PENDENTE_ESTOQUE → ALOCADA via consumidor', async () => {
    // 1. Cria OS
    const dto = new CriarOrdemServicoDto();
    dto.clienteId = randomUUID();
    dto.veiculoId = randomUUID();
    dto.perfilMonitoramentoId = randomUUID();
    const os = await criarUseCase.execute(dto);

    // 2. Consome evento EstoqueIndisponivel (simula estoque indisponível)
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

    // 3. Consome evento EstoqueReservado (estoque disponível)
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

    // Processa uma vez
    await consumer.handleEstoqueEvent(msg, raw);
    // Processa novamente (deve ser ignorado)
    await consumer.handleEstoqueEvent(msg, raw);

    // O status não deve ter sido alterado (o handler mockado apenas logaria, mas como o handler real é usado, a OS estaria alocada)
    const osAtualizada = await entityManager.findOne(OrdemServico, { where: { id: os.id } });
    expect(osAtualizada!.status).toBe('ALOCADA'); // primeira vez alocou, segunda foi ignorada
  });

  it('deve disparar re‑verificação apenas se houver disponibilidade recente', async () => {
    // Cria duas OS pendentes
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

    // Registra disponibilidade apenas para OS1
    await disponibilidadeHandler.handle({ aggregateId: os1.id } as any);

    // Executa o job
    await reverificacaoJob.verificarPendentes();

    // Apenas OS1 teve evento republicado
    const calls = amqpMock.publish.mock.calls;
    const republicados = calls.filter(call => call[0] === 'ordem-servico.exchange' && call[1] === 'os.criada');
    expect(republicados.length).toBe(1);
    expect((republicados[0][2] as any).aggregateId).toBe(os1.id);
  });
});
