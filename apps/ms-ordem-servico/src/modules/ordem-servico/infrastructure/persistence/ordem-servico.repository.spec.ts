import 'reflect-metadata';
import { RK } from '@trackland/shared/messaging';
import { OutboxMessage, OutboxStatus } from '@trackland/shared/messaging/outbox/outbox-message.entity';
import { OrdemServicoRepository } from './ordem-servico.repository';

const makeOs = () =>
  ({
    id: 'd3b07384-d9a0-4b87-8f2c-1a2b3c4d5e6f',
    clienteId: 'd3b07384-d9a0-4b87-8f2c-1a2b3c4d5e60',
    veiculoId: 'd3b07384-d9a0-4b87-8f2c-1a2b3c4d5e61',
    perfilMonitoramentoId: '33d5ca9c-4ddc-427a-b796-4e52f04abbd7',
    clearDomainEvents: jest.fn(),
  }) as any;

const makeManager = (saved: any[]) =>
  ({
    save: jest.fn(async (entity: any) => {
      saved.push(entity);
      return entity;
    }),
  }) as any;

const makeRepo = (manager: any) => {
  const repo = new OrdemServicoRepository(null as any);
  (repo as any).entityManager = {
    transaction: jest.fn(async (cb: (m: unknown) => Promise<unknown>) => cb(manager)),
  };
  return repo;
};

describe('OrdemServicoRepository.save — fail-fast de routing key (C1)', () => {
  const evento = { constructor: { name: 'OrdemServicoCriadaEvent' }, aggregateId: 'x' };

  it('evento SEM routingKey → lança erro e NÃO grava outbox', async () => {
    const saved: any[] = [];
    const manager = makeManager(saved);
    const repo = makeRepo(manager);

    await expect(repo.save(makeOs(), evento, undefined)).rejects.toThrow(/sem routingKey/i);

    const outboxRows = saved.filter((s) => s instanceof OutboxMessage);
    expect(outboxRows).toHaveLength(0);
  });

  it('evento COM routingKey → outbox gravado com ENVELOPE canônico no payload', async () => {
    const saved: any[] = [];
    const manager = makeManager(saved);
    const repo = makeRepo(manager);

    await repo.save(makeOs(), evento, RK.OS_CRIADA);

    const outboxRow = saved.find((s) => s instanceof OutboxMessage) as OutboxMessage;
    expect(outboxRow).toBeDefined();
    expect(outboxRow.routingKey).toBe(RK.OS_CRIADA);
    expect(outboxRow.status).toBe(OutboxStatus.PENDING);

    const envelope = outboxRow.payload as Record<string, any>;
    expect(envelope.eventType).toBe(RK.OS_CRIADA);
    expect(envelope.data.ordemServicoId).toBe('d3b07384-d9a0-4b87-8f2c-1a2b3c4d5e6f');
    expect(envelope.data.perfilMonitoramentoId).toBe('33d5ca9c-4ddc-427a-b796-4e52f04abbd7');
  });

  it('SEM evento de domínio → não grava outbox nem falha', async () => {
    const saved: any[] = [];
    const manager = makeManager(saved);
    const repo = makeRepo(manager);

    await repo.save(makeOs());

    expect(saved.filter((s) => s instanceof OutboxMessage)).toHaveLength(0);
  });
});
