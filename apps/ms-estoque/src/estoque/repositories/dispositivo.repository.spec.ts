import { StatusDispositivo, TipoDispositivo } from '@trackland/contracts';
import { DispositivoRepository } from './dispositivo.repository';
import { Dispositivo } from '../entities/dispositivo.entity';

describe('DispositivoRepository', () => {
  let repository: DispositivoRepository;
  let typeormRepo: {
    save: jest.Mock;
    findOne: jest.Mock;
    find: jest.Mock;
    createQueryBuilder: jest.Mock;
  };

  const dispositivo = (): Dispositivo => {
    const d = Dispositivo.criar('S1', TipoDispositivo.GPS);
    Object.assign(d, { id: 'd1' });
    return d;
  };

  beforeEach(() => {
    typeormRepo = {
      save: jest.fn(),
      findOne: jest.fn(),
      find: jest.fn(),
      createQueryBuilder: jest.fn(),
    };
    repository = new DispositivoRepository(typeormRepo as never);
  });

  it('cria via factory de domínio', () => {
    expect(repository.create('S1', TipoDispositivo.GPS)).toBeInstanceOf(
      Dispositivo,
    );
  });

  it('save/saveIn persistem', async () => {
    const d = dispositivo();
    typeormRepo.save.mockResolvedValueOnce(d);
    await expect(repository.save(d)).resolves.toBe(d);

    const save = jest.fn().mockResolvedValueOnce(d);
    const manager = { getRepository: () => ({ save }) };
    await expect(repository.saveIn(manager as never, d)).resolves.toBe(d);
  });

  it('findById e findByNumeroSerie delegam', async () => {
    typeormRepo.findOne.mockResolvedValue(dispositivo());
    await expect(repository.findById('d1')).resolves.toBeTruthy();
    await expect(repository.findByNumeroSerie('S1')).resolves.toBeTruthy();
  });

  it('list aplica filtros de status/tipo', async () => {
    typeormRepo.find.mockResolvedValueOnce([]);
    await repository.list({
      status: StatusDispositivo.DISPONIVEL,
      tipo: TipoDispositivo.GPS,
      page: 1,
      limit: 20,
    });
    expect(typeormRepo.find).toHaveBeenCalledWith({
      where: {
        status: StatusDispositivo.DISPONIVEL,
        tipo: TipoDispositivo.GPS,
      },
      order: { criadoEm: 'ASC' },
    });
  });

  it('list sem filtros busca todos', async () => {
    typeormRepo.find.mockResolvedValueOnce([]);
    await repository.list({ page: 1, limit: 20 });
    expect(typeormRepo.find).toHaveBeenCalledWith({
      where: {},
      order: { criadoEm: 'ASC' },
    });
  });

  it('listPaginated aplica filtros e retorna meta', async () => {
    const qb = {
      orderBy: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getManyAndCount: jest.fn().mockResolvedValueOnce([[dispositivo()], 1]),
    };
    typeormRepo.createQueryBuilder.mockReturnValueOnce(qb);

    const pagina = await repository.listPaginated({
      status: StatusDispositivo.DISPONIVEL,
      tipo: TipoDispositivo.GPS,
      page: 1,
      limit: 20,
    });

    expect(pagina.data).toHaveLength(1);
    expect(pagina.meta).toEqual({
      page: 1,
      limit: 20,
      total: 1,
      totalPages: 1,
    });
    expect(qb.andWhere).toHaveBeenCalledTimes(2);
  });

  it('findByIdsIn retorna vazio para lista vazia', async () => {
    await expect(repository.findByIdsIn({} as never, [])).resolves.toEqual([]);
  });

  it('findByIdsIn consulta pelo manager', async () => {
    const find = jest.fn().mockResolvedValueOnce([dispositivo()]);
    const manager = { getRepository: () => ({ find }) };
    await expect(
      repository.findByIdsIn(manager as never, ['d1']),
    ).resolves.toHaveLength(1);
  });

  it('lockDisponivelIn monta a query com FOR UPDATE SKIP LOCKED', async () => {
    const qb = {
      setLock: jest.fn().mockReturnThis(),
      setOnLocked: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValueOnce(dispositivo()),
    };
    const manager = { createQueryBuilder: jest.fn().mockReturnValue(qb) };

    await repository.lockDisponivelIn(manager as never, TipoDispositivo.GPS);

    expect(qb.setLock).toHaveBeenCalledWith('pessimistic_write');
    expect(qb.limit).toHaveBeenCalledWith(1);
    expect(qb.setOnLocked).toHaveBeenCalledWith('skip_locked');
    expect(qb.andWhere).toHaveBeenCalledWith('d.tipo = :tipo', {
      tipo: TipoDispositivo.GPS,
    });
  });

  it('countByStatus agrupa', async () => {
    const qb = {
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      groupBy: jest.fn().mockReturnThis(),
      getRawMany: jest
        .fn()
        .mockResolvedValueOnce([
          { status: StatusDispositivo.DISPONIVEL, total: 2 },
        ]),
    };
    typeormRepo.createQueryBuilder.mockReturnValueOnce(qb);

    await expect(repository.countByStatus()).resolves.toEqual([
      { status: StatusDispositivo.DISPONIVEL, total: 2 },
    ]);
  });
});
