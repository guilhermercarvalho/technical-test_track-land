import { OrdensMetricsJob } from './ordens-metrics.job';
import { OrdensService } from './ordens.service';

describe('OrdensMetricsJob', () => {
  let job: OrdensMetricsJob;
  let ordens: { atualizarMetricas: jest.Mock };

  beforeEach(() => {
    ordens = { atualizarMetricas: jest.fn() };
    job = new OrdensMetricsJob(ordens as unknown as OrdensService);
  });

  it('atualiza as métricas no bootstrap e no intervalo', async () => {
    await job.onApplicationBootstrap();
    await job.handle();
    expect(ordens.atualizarMetricas).toHaveBeenCalledTimes(2);
  });

  it('não lança quando a atualização falha', async () => {
    ordens.atualizarMetricas.mockRejectedValueOnce(new Error('db down'));
    await expect(job.handle()).resolves.toBeUndefined();
  });
});
