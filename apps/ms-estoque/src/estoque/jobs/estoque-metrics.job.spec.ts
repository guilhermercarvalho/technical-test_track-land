import { EstoqueMetricsJob } from './estoque-metrics.job';
import { EstoqueService } from '../estoque.service';

describe('EstoqueMetricsJob', () => {
  let job: EstoqueMetricsJob;
  let estoque: { atualizarMetricas: jest.Mock };

  beforeEach(() => {
    estoque = { atualizarMetricas: jest.fn() };
    job = new EstoqueMetricsJob(estoque as unknown as EstoqueService);
  });

  it('atualiza as métricas no bootstrap e no intervalo', async () => {
    await job.onApplicationBootstrap();
    await job.handle();
    expect(estoque.atualizarMetricas).toHaveBeenCalledTimes(2);
  });

  it('não lança quando a atualização falha', async () => {
    estoque.atualizarMetricas.mockRejectedValueOnce(new Error('db down'));
    await expect(job.handle()).resolves.toBeUndefined();
  });
});
