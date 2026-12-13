import { DataSource, EntityManager } from 'typeorm';
import { ROUTING_KEYS, OrdemServicoCriadaEvent } from '@trackland/contracts';
import { IdempotencyService, OutboxService } from '@trackland/shared';
import { OrdemServicoCriadaConsumer } from './ordem-servico-criada.consumer';
import { EstoqueService } from '../estoque.service';

describe('OrdemServicoCriadaConsumer', () => {
  let consumer: OrdemServicoCriadaConsumer;
  let dataSource: { transaction: jest.Mock };
  let idempotency: { markProcessed: jest.Mock };
  let estoque: { reservar: jest.Mock; atualizarMetricas: jest.Mock };
  let outbox: { enqueue: jest.Mock };

  const manager = {} as EntityManager;
  const envelope = {
    eventId: 'ev-1',
    eventType: ROUTING_KEYS.ORDEM_CRIADA,
    occurredAt: new Date().toISOString(),
    payload: {
      ordemServicoId: 'os-1',
      clienteId: 'c1',
      veiculoId: 'v1',
      perfilMonitoramentoId: 'p1',
    } as OrdemServicoCriadaEvent,
  };

  beforeEach(() => {
    dataSource = {
      transaction: jest.fn(async (cb: (m: EntityManager) => Promise<unknown>) =>
        cb(manager),
      ),
    };
    idempotency = { markProcessed: jest.fn().mockResolvedValue(true) };
    estoque = {
      reservar: jest.fn(),
      atualizarMetricas: jest.fn().mockResolvedValue(undefined),
    };
    outbox = { enqueue: jest.fn().mockResolvedValue({}) };
    consumer = new OrdemServicoCriadaConsumer(
      dataSource as unknown as DataSource,
      idempotency as unknown as IdempotencyService,
      estoque as unknown as EstoqueService,
      outbox as unknown as OutboxService,
    );
  });

  it('reserva e enfileira estoque.reservado no outbox', async () => {
    estoque.reservar.mockResolvedValueOnce({
      tipo: 'reservado',
      dispositivos: [{ numeroSerie: 'S1', tipo: 'GPS' }],
    });

    await consumer.handle(envelope);

    expect(idempotency.markProcessed).toHaveBeenCalledWith(
      manager,
      'ev-1',
      ROUTING_KEYS.ORDEM_CRIADA,
    );
    expect(outbox.enqueue).toHaveBeenCalledWith(manager, {
      routingKey: ROUTING_KEYS.ESTOQUE_RESERVADO,
      aggregateId: 'os-1',
      correlationId: undefined,
      payload: {
        ordemServicoId: 'os-1',
        dispositivosReservados: [{ numeroSerie: 'S1', tipo: 'GPS' }],
      },
    });
    expect(estoque.atualizarMetricas).toHaveBeenCalled();
  });

  it('enfileira estoque.indisponivel quando falta estoque', async () => {
    estoque.reservar.mockResolvedValueOnce({
      tipo: 'indisponivel',
      motivo: 'ESTOQUE_INSUFICIENTE',
      faltantes: ['GPS'],
    });

    await consumer.handle(envelope);

    expect(outbox.enqueue).toHaveBeenCalledWith(manager, {
      routingKey: ROUTING_KEYS.ESTOQUE_INDISPONIVEL,
      aggregateId: 'os-1',
      correlationId: undefined,
      payload: {
        ordemServicoId: 'os-1',
        motivo: 'ESTOQUE_INSUFICIENTE',
        dispositivosFaltantes: ['GPS'],
      },
    });
  });

  it('não enfileira nem reserva quando o evento é duplicado', async () => {
    idempotency.markProcessed.mockResolvedValueOnce(false);

    await consumer.handle(envelope);

    expect(estoque.reservar).not.toHaveBeenCalled();
    expect(outbox.enqueue).not.toHaveBeenCalled();
  });

  it('ignora envelope inválido', async () => {
    await consumer.handle({ eventId: 'ev-1' });
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });

  it('propaga erro transitório', async () => {
    estoque.reservar.mockRejectedValueOnce(new Error('db down'));
    await expect(consumer.handle(envelope)).rejects.toThrow('db down');
  });
});
