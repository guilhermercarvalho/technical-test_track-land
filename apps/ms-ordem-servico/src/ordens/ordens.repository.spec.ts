import { NotFoundException } from '@nestjs/common';
import { StatusOS } from '@trackland/contracts';
import { OrdensRepository } from './ordens.repository';
import { OrdemServico } from './ordem.entity';

describe('OrdensRepository', () => {
  let repo: OrdensRepository;
  let typeormRepo: {
    findOne: jest.Mock;
    save: jest.Mock;
    find: jest.Mock;
    createQueryBuilder: jest.Mock;
  };

  const os = OrdemServico.criar('c1', 'v1', 'p1');

  beforeEach(() => {
    typeormRepo = {
      findOne: jest.fn(),
      save: jest.fn(),
      find: jest.fn(),
      createQueryBuilder: jest.fn(),
    };
    repo = new OrdensRepository(typeormRepo as never);
  });

  describe('create', () => {
    it('cria uma OS via factory de domínio', () => {
      const created = repo.create({
        clienteId: 'c',
        veiculoId: 'v',
        perfilMonitoramentoId: 'p',
      });
      expect(created).toBeInstanceOf(OrdemServico);
      expect(created.status).toBe(StatusOS.CRIADA);
      expect(created.dispositivosReservados).toEqual([]);
    });
  });

  describe('save', () => {
    it('delega para o typeorm repo.save', async () => {
      typeormRepo.save.mockResolvedValueOnce(os);
      await expect(repo.save(os)).resolves.toBe(os);
      expect(typeormRepo.save).toHaveBeenCalledWith(os);
    });
  });

  describe('findById', () => {
    it('retorna a OS quando encontrada', async () => {
      typeormRepo.findOne.mockResolvedValueOnce(os);
      await expect(repo.findById('id-1')).resolves.toBe(os);
      expect(typeormRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'id-1' },
      });
    });

    it('retorna null quando não encontrada', async () => {
      typeormRepo.findOne.mockResolvedValueOnce(null);
      await expect(repo.findById('id-1')).resolves.toBeNull();
    });
  });

  describe('findByIdOrThrow', () => {
    it('retorna a OS quando encontrada', async () => {
      typeormRepo.findOne.mockResolvedValueOnce(os);
      await expect(repo.findByIdOrThrow('id-1')).resolves.toBe(os);
    });

    it('lança NotFoundException quando não encontrada', async () => {
      typeormRepo.findOne.mockResolvedValueOnce(null);
      await expect(repo.findByIdOrThrow('nope')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('findByIdOrThrowIn', () => {
    it('usa o manager informado', async () => {
      const manager = {
        getRepository: jest.fn().mockReturnValue({
          findOne: jest.fn().mockResolvedValueOnce(os),
        }),
      };
      await expect(
        repo.findByIdOrThrowIn(manager as never, 'id-1'),
      ).resolves.toBe(os);
      expect(manager.getRepository).toHaveBeenCalledWith(OrdemServico);
    });

    it('lança NotFoundException quando via manager não encontra', async () => {
      const manager = {
        getRepository: jest.fn().mockReturnValue({
          findOne: jest.fn().mockResolvedValueOnce(null),
        }),
      };
      await expect(
        repo.findByIdOrThrowIn(manager as never, 'nope'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('saveIn', () => {
    it('salva via manager.getRepository', async () => {
      const save = jest.fn().mockResolvedValueOnce(os);
      const manager = {
        getRepository: jest.fn().mockReturnValue({ save }),
      };
      await expect(repo.saveIn(manager as never, os)).resolves.toBe(os);
      expect(save).toHaveBeenCalledWith(os);
    });
  });

  describe('findByStatus', () => {
    it('delega para repo.find com status', async () => {
      typeormRepo.find.mockResolvedValueOnce([os]);
      await expect(repo.findByStatus(StatusOS.CRIADA)).resolves.toEqual([os]);
      expect(typeormRepo.find).toHaveBeenCalledWith({
        where: { status: StatusOS.CRIADA },
      });
    });
  });

  describe('findByStatuses', () => {
    it('busca múltiplos status em uma query', async () => {
      typeormRepo.find.mockResolvedValueOnce([os]);
      await repo.findByStatuses([StatusOS.CRIADA, StatusOS.PENDENTE]);
      expect(typeormRepo.find).toHaveBeenCalledWith({
        where: {
          status: expect.objectContaining({ _type: 'in' }),
        },
      });
    });
  });

  describe('listPaginated', () => {
    it('aplica filtros, paginação e retorna meta', async () => {
      const qb = {
        orderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValueOnce([[os], 1]),
      };
      typeormRepo.createQueryBuilder.mockReturnValueOnce(qb);

      const pagina = await repo.listPaginated({
        clienteId: 'c1',
        status: StatusOS.CRIADA,
        page: 1,
        limit: 20,
      });

      expect(pagina.data).toEqual([os]);
      expect(pagina.meta).toEqual({
        page: 1,
        limit: 20,
        total: 1,
        totalPages: 1,
      });
      expect(qb.skip).toHaveBeenCalledWith(0);
      expect(qb.take).toHaveBeenCalledWith(20);
    });
  });

  describe('list', () => {
    it('delega para repo.find ordenando por criadoEm DESC', async () => {
      typeormRepo.find.mockResolvedValueOnce([os]);
      await expect(repo.list()).resolves.toEqual([os]);
      expect(typeormRepo.find).toHaveBeenCalledWith({
        order: { criadoEm: 'DESC' },
      });
    });
  });

  describe('countByStatus', () => {
    it('agrupa por status', async () => {
      const getRawMany = jest
        .fn()
        .mockResolvedValueOnce([{ status: StatusOS.CRIADA, total: 2 }]);
      typeormRepo.createQueryBuilder.mockReturnValueOnce({
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        groupBy: jest.fn().mockReturnThis(),
        getRawMany,
      });

      await expect(repo.countByStatus()).resolves.toEqual([
        { status: StatusOS.CRIADA, total: 2 },
      ]);
    });
  });
});
