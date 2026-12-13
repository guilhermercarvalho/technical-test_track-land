import { DataSource, EntityManager } from 'typeorm';
import { ROUTING_KEYS } from '@trackland/contracts';
import { IdempotencyService } from '@trackland/shared';
import { OrdemServicoCanceladaConsumer } from './ordem-servico-cancelada.consumer';
import { EstoqueService } from '../estoque.service';

describe('OrdemServicoCanceladaConsumer', () => {
  let consumer: OrdemServicoCanceladaConsumer;
  let dataSource: { transaction: jest.Mock };
  let idempotency: { markProcessed: jest.Mock };
  let estoque: { liberarPorOrdem: jest.Mock; atualizarMetricas: jest.Mock };

  const manager = {} as EntityManager;
  const envelope = {
    eventId: 'ev-1',
    eventType: ROUTING_KEYS.ORDEM_CANCELADA,
    occurredAt: new Date().toISOString(),
    payload: { ordemServicoId: 'os-1', clienteId: 'c1' },
  };

  beforeEach(() => {
    dataSource = {
      transaction: jest.fn(async (cb: (m: EntityManager) => Promise<unknown>) =>
        cb(manager),
      ),
    };
    idempotency = { markProcessed: jest.fn().mockResolvedValue(true) };
    estoque = {
      liberarPorOrdem: jest.fn().mockResolvedValue(2),
      atualizarMetricas: jest.fn().mockResolvedValue(undefined),
    };
    consumer = new OrdemServicoCanceladaConsumer(
      dataSource as unknown as DataSource,
      idempotency as unknown as IdempotencyService,
      estoque as unknown as EstoqueService,
    );
  });

  it('libera reservas da OS', async () => {
    await consumer.handle(envelope);

    expect(estoque.liberarPorOrdem).toHaveBeenCalledWith(manager, 'os-1');
    expect(estoque.atualizarMetricas).toHaveBeenCalled();
  });

  it('ignora evento duplicado', async () => {
    idempotency.markProcessed.mockResolvedValueOnce(false);

    await consumer.handle(envelope);

    expect(estoque.liberarPorOrdem).not.toHaveBeenCalled();
  });

  it('ignora envelope inválido', async () => {
    await consumer.handle({ eventId: 'ev-1' });
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });

  it('propaga erro transitório', async () => {
    estoque.liberarPorOrdem.mockRejectedValueOnce(new Error('db down'));
    await expect(consumer.handle(envelope)).rejects.toThrow('db down');
  });
});
