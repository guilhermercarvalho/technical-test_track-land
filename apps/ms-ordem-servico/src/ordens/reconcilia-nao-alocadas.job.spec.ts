import { ReconciliaNaoAlocadasJob } from './reconcilia-nao-alocadas.job';
import { OrdensService } from './ordens.service';

describe('ReconciliaNaoAlocadasJob', () => {
  let job: ReconciliaNaoAlocadasJob;
  let ordens: { reconciliarNaoAlocadas: jest.Mock };

  beforeEach(() => {
    ordens = { reconciliarNaoAlocadas: jest.fn() };
    // @ts-expect-error mock parcial da dependência
    job = new ReconciliaNaoAlocadasJob(ordens);
  });

  it('dispara a reconciliação', async () => {
    ordens.reconciliarNaoAlocadas.mockResolvedValueOnce(2);
    await job.handle();
    expect(ordens.reconciliarNaoAlocadas).toHaveBeenCalledTimes(1);
  });

  it('não lança quando a reconciliação falha', async () => {
    ordens.reconciliarNaoAlocadas.mockRejectedValueOnce(new Error('db down'));
    await expect(job.handle()).resolves.toBeUndefined();
  });
});
