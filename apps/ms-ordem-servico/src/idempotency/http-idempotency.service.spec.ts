import { ConflictException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { HttpIdempotencyService } from './http-idempotency.service';
import {
  HttpIdempotencyRecord,
  HttpIdempotencyStatus,
} from './http-idempotency.entity';

describe('HttpIdempotencyService', () => {
  let service: HttpIdempotencyService;
  let dataSource: { transaction: jest.Mock; getRepository: jest.Mock };
  let manager: {
    createQueryBuilder: jest.Mock;
    getRepository: jest.Mock;
  };
  let insertRaw: unknown[];
  let findOneBy: jest.Mock;
  let update: jest.Mock;

  const requestHash = 'hash-1';

  beforeEach(() => {
    insertRaw = [{ key: 'idem-key' }];
    findOneBy = jest.fn();
    update = jest.fn().mockResolvedValue({});
    const insertBuilder = {
      insert: jest.fn().mockReturnThis(),
      into: jest.fn().mockReturnThis(),
      values: jest.fn().mockReturnThis(),
      orIgnore: jest.fn().mockReturnThis(),
      returning: jest.fn().mockReturnThis(),
      execute: jest.fn(async () => ({ raw: insertRaw })),
    };
    manager = {
      createQueryBuilder: jest.fn(() => insertBuilder),
      getRepository: jest.fn(() => ({ findOneBy, update })),
    };
    dataSource = {
      transaction: jest.fn(async (cb: (m: EntityManager) => Promise<unknown>) =>
        cb(manager as unknown as EntityManager),
      ),
      getRepository: jest.fn(() => ({
        createQueryBuilder: jest.fn(() => ({
          delete: jest.fn().mockReturnThis(),
          from: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          execute: jest.fn(async () => ({ affected: 2 })),
        })),
      })),
    };
    service = new HttpIdempotencyService(dataSource as unknown as DataSource);
  });

  it('executa e grava a resposta na primeira requisição', async () => {
    const handler = jest.fn().mockResolvedValue({
      status: 201,
      body: { id: 'os-1' },
    });

    await expect(
      service.execute('idem-key', requestHash, handler),
    ).resolves.toEqual({
      status: 201,
      body: { id: 'os-1' },
      replayed: false,
    });
    expect(handler).toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith(
      { key: 'idem-key' },
      expect.objectContaining({
        status: HttpIdempotencyStatus.COMPLETED,
        responseStatus: 201,
      }),
    );
  });

  it('replaya a mesma resposta para a mesma chave/hash', async () => {
    insertRaw = [];
    findOneBy.mockResolvedValueOnce({
      key: 'idem-key',
      requestHash,
      status: HttpIdempotencyStatus.COMPLETED,
      responseStatus: 201,
      responseBody: { id: 'os-1' },
    });
    const handler = jest.fn();

    await expect(
      service.execute('idem-key', requestHash, handler),
    ).resolves.toEqual({
      status: 201,
      body: { id: 'os-1' },
      replayed: true,
    });
    expect(handler).not.toHaveBeenCalled();
  });

  it('rejeita a mesma chave com payload diferente', async () => {
    insertRaw = [];
    findOneBy.mockResolvedValueOnce({
      key: 'idem-key',
      requestHash: 'other',
      status: HttpIdempotencyStatus.COMPLETED,
      responseStatus: 201,
      responseBody: {},
    });

    await expect(
      service.execute('idem-key', requestHash, jest.fn()),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejeita quando a chave está em andamento', async () => {
    insertRaw = [];
    findOneBy.mockResolvedValueOnce({
      key: 'idem-key',
      requestHash,
      status: HttpIdempotencyStatus.PENDING,
      responseStatus: null,
      responseBody: null,
    });

    await expect(
      service.execute('idem-key', requestHash, jest.fn()),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('remove registros expirados no cleanup', async () => {
    await expect(service.cleanup()).resolves.toBe(2);
  });
});
