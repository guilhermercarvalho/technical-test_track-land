import { EntityManager } from 'typeorm';
import { IdempotencyService } from './idempotency.service';

describe('IdempotencyService', () => {
  let service: IdempotencyService;
  let execute: jest.Mock;

  const montarManager = (): EntityManager => {
    const qb = {
      insert: jest.fn().mockReturnThis(),
      into: jest.fn().mockReturnThis(),
      values: jest.fn().mockReturnThis(),
      orIgnore: jest.fn().mockReturnThis(),
      returning: jest.fn().mockReturnThis(),
      execute,
      delete: jest.fn().mockReturnThis(),
      from: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
    };
    return {
      createQueryBuilder: jest.fn().mockReturnValue(qb),
    } as unknown as EntityManager;
  };

  beforeEach(() => {
    execute = jest.fn();
    service = new IdempotencyService();
  });

  it('retorna true quando o eventId é inserido', async () => {
    execute.mockResolvedValueOnce({ raw: [{ eventId: 'ev-1' }] });
    await expect(
      service.markProcessed(montarManager(), 'ev-1', 'EstoqueReservado'),
    ).resolves.toBe(true);
  });

  it('retorna false quando o ON CONFLICT não insere', async () => {
    execute.mockResolvedValueOnce({ raw: [] });
    await expect(
      service.markProcessed(montarManager(), 'ev-1', 'x'),
    ).resolves.toBe(false);
  });

  it('retorna true para eventId vazio sem executar', async () => {
    await expect(service.markProcessed(montarManager(), '', 'x')).resolves.toBe(
      true,
    );
    expect(execute).not.toHaveBeenCalled();
  });

  it('propaga erros de infraestrutura', async () => {
    execute.mockRejectedValueOnce(new Error('connection refused'));
    await expect(
      service.markProcessed(montarManager(), 'ev-1', 'x'),
    ).rejects.toThrow('connection refused');
  });

  it('remove registros antigos no cleanup', async () => {
    execute.mockResolvedValueOnce({ affected: 3 });
    await expect(service.cleanup(montarManager(), 7)).resolves.toBe(3);
  });
});
