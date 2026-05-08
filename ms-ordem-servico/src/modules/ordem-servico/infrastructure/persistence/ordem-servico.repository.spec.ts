import { Test, TestingModule } from '@nestjs/testing';
import { TypeOrmModule, getEntityManagerToken } from '@nestjs/typeorm';
import { EntityManager } from 'typeorm';
import { OrdemServico } from '../../domain/entities/ordem-servico.entity';
import { IOrdemServicoRepository } from '../../domain/repositories/ordem-servico.repository.interface';
import { OrdemServicoRepository } from './ordem-servico.repository';
import { OutboxMessage, OutboxStatus } from './outbox-message.entity';

describe('OrdemServicoRepository (Integration)', () => {
  let repo: IOrdemServicoRepository;
  let entityManager: EntityManager;
  let module: TestingModule;

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRoot({
          type: 'postgres',
          url:
            process.env.DATABASE_URL ||
            'postgresql://postgres:postgres@db:5432/postgres?schema=public',
          entities: [OrdemServico, OutboxMessage],
          synchronize: true,
          dropSchema: true,
        }),
        TypeOrmModule.forFeature([OrdemServico, OutboxMessage]),
      ],
      providers: [
        OrdemServicoRepository,
        { provide: 'IOrdemServicoRepository', useExisting: OrdemServicoRepository },
      ],
    }).compile();

    repo = module.get<IOrdemServicoRepository>('IOrdemServicoRepository');
    entityManager = module.get<EntityManager>(getEntityManagerToken());
  });

  afterAll(async () => {
    await module.close();
  });

  it('deve persistir OrdemServico e OutboxMessage na mesma transação', async () => {
    const os = new OrdemServico();
    os.clienteId = '11111111-1111-1111-1111-111111111111';
    os.veiculoId = '22222222-2222-2222-2222-222222222222';
    os.perfilMonitoramentoId = '33333333-3333-3333-3333-333333333333';

    const evento = { constructor: { name: 'OrdemServicoCriada' }, id: os.id };

    const saved = await repo.save(os, evento);

    expect(saved.id).toBeDefined();
    expect(saved.status).toBe('CRIADA');

    // Consulta a tabela de outbox diretamente
    const outboxMessages = await entityManager.find(OutboxMessage);
    expect(outboxMessages).toHaveLength(1);
    expect(outboxMessages[0].type).toBe('OrdemServicoCriada');
    expect(outboxMessages[0].status).toBe(OutboxStatus.PENDING);
  });
});
