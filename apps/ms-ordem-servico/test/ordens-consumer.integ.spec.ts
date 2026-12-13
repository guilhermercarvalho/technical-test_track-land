import { randomUUID } from 'node:crypto';
import {
  PostgreSqlContainer,
  StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import { NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Role, ROUTING_KEYS, StatusOS } from '@trackland/contracts';
import {
  AuditLog,
  AuditService,
  EventPublisher,
  IdempotencyRecord,
  IdempotencyService,
  JwtPayload,
  OutboxMessage,
  OutboxPublisherJob,
  OutboxService,
  OutboxStatus,
} from '@trackland/shared';
import { OrdemServico } from '../src/ordens/ordem.entity';
import { OrdensRepository } from '../src/ordens/ordens.repository';
import { OrdensService } from '../src/ordens/ordens.service';
import { EstoqueEventConsumer } from '../src/ordens/estoque-event.consumer';

const admin: JwtPayload = {
  sub: 'admin-1',
  username: 'admin',
  role: Role.ADMIN,
  isAdmin: true,
};
const cliente1: JwtPayload = {
  sub: 'cliente-1',
  username: 'cliente1',
  role: Role.CLIENTE,
  clienteId: '11111111-1111-4111-8111-111111111111',
  isAdmin: false,
};
const cliente2: JwtPayload = {
  sub: 'cliente-2',
  username: 'cliente2',
  role: Role.CLIENTE,
  clienteId: '11111111-1111-4111-8111-111111111112',
  isAdmin: false,
};

const dto = {
  clienteId: '99999999-9999-4999-8999-999999999999',
  veiculoId: randomUUID(),
  perfilMonitoramentoId: randomUUID(),
};

/**
 * Integração real (Testcontainers/PostgreSQL): OS + outbox + auditoria +
 * consumer de estoque + idempotência + RBAC.
 */
describe('OrdensService + EstoqueEventConsumer (Testcontainers)', () => {
  let container: StartedPostgreSqlContainer;
  let dataSource: DataSource;
  let repository: OrdensRepository;
  let service: OrdensService;
  let consumer: EstoqueEventConsumer;
  let publisher: { publishEnvelope: jest.Mock };

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:16-alpine')
      .withDatabase('trackland_os_test')
      .withUsername('dev')
      .withPassword('dev-pass')
      .start();

    dataSource = new DataSource({
      type: 'postgres',
      url: container.getConnectionUri(),
      entities: [
        OrdemServico,
        OutboxMessage,
        AuditLog,
        IdempotencyRecord,
      ],
      synchronize: true,
      dropSchema: true,
    });
    await dataSource.initialize();

    repository = new OrdensRepository(
      dataSource.getRepository(OrdemServico),
    );
    service = new OrdensService(
      repository,
      dataSource,
      new OutboxService(dataSource.getRepository(OutboxMessage)),
      new AuditService(dataSource),
    );
    consumer = new EstoqueEventConsumer(
      dataSource,
      service,
      new IdempotencyService(),
    );
    publisher = {
      publishEnvelope: jest.fn().mockResolvedValue({ status: 'published' }),
    };
  }, 120_000);

  beforeEach(async () => {
    await dataSource.getRepository(OutboxMessage).createQueryBuilder().delete().execute();
    await dataSource.getRepository(AuditLog).createQueryBuilder().delete().execute();
    await dataSource
      .getRepository(IdempotencyRecord)
      .createQueryBuilder()
      .delete()
      .execute();
    await dataSource
      .getRepository(OrdemServico)
      .createQueryBuilder()
      .delete()
      .execute();
  });

  afterAll(async () => {
    await dataSource?.destroy();
    await container?.stop();
  }, 60_000);

  it('cria OS com outbox + auditoria e publica via OutboxPublisherJob', async () => {
    const os = await service.criar(dto, cliente1);

    expect(os.clienteId).toBe(cliente1.clienteId);

    const outbox = await dataSource.getRepository(OutboxMessage).find();
    expect(outbox).toHaveLength(1);
    expect(outbox[0]).toMatchObject({
      routingKey: ROUTING_KEYS.ORDEM_CRIADA,
      aggregateId: os.id,
      status: OutboxStatus.PENDING,
    });

    const auditoria = await dataSource.getRepository(AuditLog).find();
    expect(auditoria[0]).toMatchObject({
      action: 'OS_CRIADA',
      resourceId: os.id,
      actorId: cliente1.sub,
    });

    const job = new OutboxPublisherJob(
      dataSource,
      publisher as unknown as EventPublisher,
    );
    await job.drain();

    const published = await dataSource
      .getRepository(OutboxMessage)
      .findOneByOrFail({ id: outbox[0].id });
    expect(published.status).toBe(OutboxStatus.PUBLISHED);
    expect(publisher.publishEnvelope).toHaveBeenCalledWith(
      expect.objectContaining({
        eventId: outbox[0].eventId,
        eventType: ROUTING_KEYS.ORDEM_CRIADA,
      }),
    );
  });

  it('aplica estoque.reservado de forma idempotente', async () => {
    const os = await service.criar(dto, admin);
    const envelope = {
      eventId: randomUUID(),
      eventType: ROUTING_KEYS.ESTOQUE_RESERVADO,
      occurredAt: new Date().toISOString(),
      payload: {
        ordemServicoId: os.id,
        dispositivosReservados: [{ numeroSerie: 'S1', tipo: 'GPS' }],
      },
    };

    await consumer.onReservado(envelope);
    await consumer.onReservado(envelope);

    const atualizada = await repository.findByIdOrThrow(os.id);
    expect(atualizada.status).toBe(StatusOS.ALOCADA);
    expect(atualizada.dispositivosReservados).toEqual([
      { numeroSerie: 'S1', tipo: 'GPS' },
    ]);
    expect(
      await dataSource.getRepository(IdempotencyRecord).count(),
    ).toBe(1);
  });

  it('aplica estoque.indisponivel como PENDENTE', async () => {
    const os = await service.criar(dto, admin);

    await consumer.onIndisponivel({
      eventId: randomUUID(),
      eventType: ROUTING_KEYS.ESTOQUE_INDISPONIVEL,
      occurredAt: new Date().toISOString(),
      payload: {
        ordemServicoId: os.id,
        motivo: 'ESTOQUE_INSUFICIENTE',
        dispositivosFaltantes: ['GPS'],
      },
    });

    await expect(repository.findByIdOrThrow(os.id)).resolves.toMatchObject({
      status: StatusOS.PENDENTE,
    });
  });

  it('aplica escopo por cliente e libera admin', async () => {
    const os = await service.criar(dto, cliente1);

    await expect(service.consultar(os.id, cliente2)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.consultar(os.id, admin)).resolves.toMatchObject({
      id: os.id,
    });
    await expect(
      service.listar({ page: 1, limit: 20 }, cliente1),
    ).resolves.toMatchObject({ meta: { total: 1 } });
  });
});
