import { DataSource, EntityManager } from 'typeorm';
import { ROUTING_KEYS } from '@trackland/contracts';
import { OutboxService } from '@trackland/shared';
import { ReservaExpiradaJob } from './reserva-expirada.job';
import { EstoqueService } from '../estoque.service';

describe('ReservaExpiradaJob', () => {
  let job: ReservaExpiradaJob;
  let dataSource: { transaction: jest.Mock };
  let estoque: { expirarReservas: jest.Mock; atualizarMetricas: jest.Mock };
  let outbox: { enqueue: jest.Mock };

  const manager = {} as EntityManager;

  beforeEach(() => {
    dataSource = {
      transaction: jest.fn(async (cb: (m: EntityManager) => Promise<unknown>) =>
        cb(manager),
      ),
    };
    estoque = {
      expirarReservas: jest.fn(),
      atualizarMetricas: jest.fn().mockResolvedValue(undefined),
    };
    outbox = { enqueue: jest.fn().mockResolvedValue({}) };
    job = new ReservaExpiradaJob(
      dataSource as unknown as DataSource,
      estoque as unknown as EstoqueService,
      outbox as unknown as OutboxService,
    );
  });

  it('expira e enfileira indisponibilidade para cada OS afetada', async () => {
    estoque.expirarReservas.mockResolvedValueOnce({
      total: 2,
      ordemServicoIds: ['os-1', 'os-2'],
    });

    await job.handle();

    expect(estoque.expirarReservas).toHaveBeenCalledWith(manager);
    expect(outbox.enqueue).toHaveBeenCalledTimes(2);
    expect(outbox.enqueue).toHaveBeenCalledWith(manager, {
      routingKey: ROUTING_KEYS.ESTOQUE_INDISPONIVEL,
      aggregateId: 'os-1',
      payload: {
        ordemServicoId: 'os-1',
        motivo: 'RESERVA_EXPIRADA',
        dispositivosFaltantes: [],
      },
    });
    expect(estoque.atualizarMetricas).toHaveBeenCalled();
  });

  it('não enfileira quando não há reservas vencidas', async () => {
    estoque.expirarReservas.mockResolvedValueOnce({
      total: 0,
      ordemServicoIds: [],
    });

    await job.handle();

    expect(outbox.enqueue).not.toHaveBeenCalled();
    expect(estoque.atualizarMetricas).not.toHaveBeenCalled();
  });

  it('não lança quando a expiração falha', async () => {
    estoque.expirarReservas.mockRejectedValueOnce(new Error('db down'));
    await expect(job.handle()).resolves.toBeUndefined();
  });
});
