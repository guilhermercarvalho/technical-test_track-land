import { HttpIdempotencyCleanupJob } from './http-idempotency-cleanup.job';
import { HttpIdempotencyService } from './http-idempotency.service';

describe('HttpIdempotencyCleanupJob', () => {
  it('remove expirados e não lança em falha', async () => {
    const service = { cleanup: jest.fn().mockResolvedValueOnce(3) };
    const job = new HttpIdempotencyCleanupJob(
      service as unknown as HttpIdempotencyService,
    );
    await expect(job.handle()).resolves.toBeUndefined();
    expect(service.cleanup).toHaveBeenCalled();

    service.cleanup.mockRejectedValueOnce(new Error('db down'));
    await expect(job.handle()).resolves.toBeUndefined();
  });
});
