import { NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { Role, ROUTING_KEYS, StatusOS } from '@trackland/contracts';
import { OutboxService } from '@trackland/shared';
import { OrdensService } from './ordens.service';
import { OrdemServico } from './ordem.entity';

describe('OrdensService', () => {
  let service: OrdensService;
  let repository: {
    create: jest.Mock;
    save: jest.Mock;
    findByIdOrThrow: jest.Mock;
    findByIdOrThrowIn: jest.Mock;
    saveIn: jest.Mock;
    findByStatuses: jest.Mock;
    list: jest.Mock;
    listPaginated: jest.Mock;
    countByStatus: jest.Mock;
  };
  let dataSource: { transaction: jest.Mock };
  let outbox: { enqueue: jest.Mock; hasPending: jest.Mock };
  let audit: { record: jest.Mock };
  let metrics: { counter: jest.Mock; gauge: jest.Mock };
  let gauge: { set: jest.Mock; reset: jest.Mock };
  let manager: EntityManager;

  const dto = { clienteId: 'c1', veiculoId: 'v1', perfilMonitoramentoId: 'p1' };
  const admin = {
    sub: 'admin-1',
    username: 'admin',
    role: Role.ADMIN,
    isAdmin: true,
  };
  const dispositivos = [{ numeroSerie: 'S1', tipo: 'GPS' }];

  const osSalva = (extra: Partial<OrdemServico> = {}): OrdemServico => {
    const os = OrdemServico.criar('c1', 'v1', 'p1');
    Object.assign(os, { id: 'os-1', ...extra });
    return os;
  };

  beforeEach(() => {
    manager = {} as EntityManager;
    repository = {
      create: jest.fn(),
      save: jest.fn(),
      findByIdOrThrow: jest.fn(),
      findByIdOrThrowIn: jest.fn(),
      saveIn: jest.fn(),
      findByStatuses: jest.fn(),
      list: jest.fn(),
      listPaginated: jest.fn(),
      countByStatus: jest.fn(),
    };
    dataSource = {
      transaction: jest.fn(async (cb: (m: EntityManager) => Promise<unknown>) =>
        cb(manager),
      ),
    };
    outbox = {
      enqueue: jest.fn().mockResolvedValue({}),
      hasPending: jest.fn().mockResolvedValue(false),
    };
    audit = { record: jest.fn().mockResolvedValue({}) };
    gauge = { set: jest.fn(), reset: jest.fn() };
    metrics = {
      counter: jest.fn().mockReturnValue({ inc: jest.fn() }),
      gauge: jest.fn().mockReturnValue(gauge),
    };
    service = new OrdensService(
      repository as never,
      dataSource as unknown as DataSource,
      outbox as unknown as OutboxService,
      audit as never,
      metrics as never,
    );
  });

  describe('criar', () => {
    it('salva a OS e enfileira ordem.criada na mesma transação', async () => {
      const criada = osSalva();
      const salva = osSalva();
      repository.create.mockReturnValueOnce(criada);
      repository.saveIn.mockResolvedValueOnce(salva);

      await service.criar(dto);

      expect(repository.create).toHaveBeenCalledWith(dto);
      expect(repository.saveIn).toHaveBeenCalledWith(manager, criada);
      expect(outbox.enqueue).toHaveBeenCalledWith(manager, {
        routingKey: ROUTING_KEYS.ORDEM_CRIADA,
        aggregateId: 'os-1',
        payload: {
          ordemServicoId: 'os-1',
          clienteId: 'c1',
          veiculoId: 'v1',
          perfilMonitoramentoId: 'p1',
        },
      });
      expect(metrics.counter).toHaveBeenCalledWith(
        'trackland_ordens_criadas_total',
        expect.any(String),
      );
    });
  });

  describe('cancelar', () => {
    it('cancela e enfileira ordem.cancelada', async () => {
      const os = osSalva();
      repository.findByIdOrThrowIn.mockResolvedValueOnce(os);
      repository.saveIn.mockResolvedValueOnce(os);

      await service.cancelar('os-1');

      expect(os.status).toBe(StatusOS.CANCELADA);
      expect(outbox.enqueue).toHaveBeenCalledWith(manager, {
        routingKey: ROUTING_KEYS.ORDEM_CANCELADA,
        aggregateId: 'os-1',
        payload: { ordemServicoId: 'os-1', clienteId: 'c1' },
      });
    });

    it('não enfileira novamente se já estava cancelada', async () => {
      const os = osSalva({ status: StatusOS.CANCELADA });
      repository.findByIdOrThrowIn.mockResolvedValueOnce(os);
      repository.saveIn.mockResolvedValueOnce(os);

      await service.cancelar('os-1');

      expect(outbox.enqueue).not.toHaveBeenCalled();
    });
  });

  describe('consultar/listar', () => {
    it('delega consultar para findByIdOrThrow', async () => {
      repository.findByIdOrThrow.mockRejectedValueOnce(new NotFoundException());
      await expect(service.consultar('nope')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('delega listar para repository.listPaginated', async () => {
      repository.listPaginated.mockResolvedValueOnce({
        data: [osSalva()],
        meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
      });
      await expect(
        service.listar({ page: 1, limit: 20 }, admin),
      ).resolves.toMatchObject({ data: [expect.any(OrdemServico)] });
    });
  });

  describe('alocarIn', () => {
    it('transita CRIADA → ALOCADA dentro do manager', async () => {
      const os = osSalva();
      repository.findByIdOrThrowIn.mockResolvedValueOnce(os);
      repository.saveIn.mockResolvedValueOnce(os);

      const resultado = await service.alocarIn(manager, 'os-1', dispositivos);

      expect(resultado.status).toBe(StatusOS.ALOCADA);
      expect(resultado.dispositivosReservados).toEqual(dispositivos);
      expect(repository.saveIn).toHaveBeenCalledWith(manager, os);
    });

    it('é no-op para OS já ALOCADA (entrega duplicada)', async () => {
      const os = osSalva({ status: StatusOS.ALOCADA });
      repository.findByIdOrThrowIn.mockResolvedValueOnce(os);

      await service.alocarIn(manager, 'os-1', dispositivos);

      expect(repository.saveIn).not.toHaveBeenCalled();
    });

    it('é no-op para OS CANCELADA', async () => {
      const os = osSalva({ status: StatusOS.CANCELADA });
      repository.findByIdOrThrowIn.mockResolvedValueOnce(os);

      await service.alocarIn(manager, 'os-1', dispositivos);

      expect(repository.saveIn).not.toHaveBeenCalled();
    });
  });

  describe('marcarPendenteIn', () => {
    it('transita CRIADA → PENDENTE', async () => {
      const os = osSalva();
      repository.findByIdOrThrowIn.mockResolvedValueOnce(os);
      repository.saveIn.mockResolvedValueOnce(os);

      const resultado = await service.marcarPendenteIn(manager, 'os-1');

      expect(resultado.status).toBe(StatusOS.PENDENTE);
      expect(repository.saveIn).toHaveBeenCalled();
    });

    it('é no-op para OS já PENDENTE', async () => {
      const os = osSalva({ status: StatusOS.PENDENTE });
      repository.findByIdOrThrowIn.mockResolvedValueOnce(os);

      await service.marcarPendenteIn(manager, 'os-1');

      expect(repository.saveIn).not.toHaveBeenCalled();
    });

    it('não rebaixa ALOCADA sem motivo de expiração', async () => {
      const os = osSalva({ status: StatusOS.ALOCADA });
      repository.findByIdOrThrowIn.mockResolvedValueOnce(os);

      await service.marcarPendenteIn(manager, 'os-1', 'ESTOQUE_INSUFICIENTE');

      expect(repository.saveIn).not.toHaveBeenCalled();
    });

    it('rebaixa ALOCADA → PENDENTE quando a reserva expirou', async () => {
      const os = osSalva({
        status: StatusOS.ALOCADA,
        dispositivosReservados: dispositivos,
      });
      repository.findByIdOrThrowIn.mockResolvedValueOnce(os);
      repository.saveIn.mockResolvedValueOnce(os);

      const resultado = await service.marcarPendenteIn(
        manager,
        'os-1',
        'RESERVA_EXPIRADA',
      );

      expect(resultado.status).toBe(StatusOS.PENDENTE);
      expect(resultado.dispositivosReservados).toEqual([]);
      expect(repository.saveIn).toHaveBeenCalled();
    });

    it('é no-op para OS CANCELADA', async () => {
      const os = osSalva({ status: StatusOS.CANCELADA });
      repository.findByIdOrThrowIn.mockResolvedValueOnce(os);

      await service.marcarPendenteIn(manager, 'os-1');

      expect(repository.saveIn).not.toHaveBeenCalled();
    });
  });

  describe('reconciliarNaoAlocadas', () => {
    it('enfileira ordem.criada para OS CRIADA e PENDENTE', async () => {
      const criada = osSalva({ status: StatusOS.CRIADA });
      const pendente = osSalva({ status: StatusOS.PENDENTE, id: 'os-2' });
      repository.findByStatuses.mockResolvedValueOnce([criada, pendente]);

      const total = await service.reconciliarNaoAlocadas();

      expect(total).toBe(2);
      expect(repository.findByStatuses).toHaveBeenCalledWith([
        StatusOS.CRIADA,
        StatusOS.PENDENTE,
      ]);
      expect(outbox.enqueue).toHaveBeenCalledTimes(2);
    });

    it('não duplica evento se já existe um pendente no outbox', async () => {
      repository.findByStatuses.mockResolvedValueOnce([osSalva()]);
      outbox.hasPending.mockResolvedValueOnce(true);

      await expect(service.reconciliarNaoAlocadas()).resolves.toBe(0);
      expect(outbox.enqueue).not.toHaveBeenCalled();
    });

    it('retorna 0 quando não há OS pendentes', async () => {
      repository.findByStatuses.mockResolvedValueOnce([]);
      await expect(service.reconciliarNaoAlocadas()).resolves.toBe(0);
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });
  });

  describe('atualizarMetricas', () => {
    it('publica gauge por status', async () => {
      repository.countByStatus.mockResolvedValueOnce([
        { status: StatusOS.CRIADA, total: 3 },
        { status: StatusOS.ALOCADA, total: 2 },
      ]);

      await service.atualizarMetricas();

      expect(gauge.reset).toHaveBeenCalled();
      expect(gauge.set).toHaveBeenCalledWith({ status: StatusOS.CRIADA }, 3);
      expect(gauge.set).toHaveBeenCalledWith({ status: StatusOS.ALOCADA }, 2);
    });
  });
});
