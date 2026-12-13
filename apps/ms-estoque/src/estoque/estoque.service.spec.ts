import { ConflictException, NotFoundException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import {
  StatusDispositivo,
  StatusReserva,
  TipoDispositivo,
} from '@trackland/contracts';
import { EstoqueService } from './estoque.service';
import { Dispositivo } from './entities/dispositivo.entity';
import { Reserva } from './entities/reserva.entity';

describe('EstoqueService', () => {
  let service: EstoqueService;
  let dispositivos: {
    findByIdsIn: jest.Mock;
    lockDisponivelIn: jest.Mock;
    saveIn: jest.Mock;
    findByNumeroSerie: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    list: jest.Mock;
    findById: jest.Mock;
    countByStatus: jest.Mock;
  };
  let reservas: {
    findAtivasPorOrdemIn: jest.Mock;
    saveIn: jest.Mock;
    findAtivasExpiradasIn: jest.Mock;
    findByOrdem: jest.Mock;
    list: jest.Mock;
    listPaginated: jest.Mock;
  };
  let perfis: { findTiposIn: jest.Mock };
  let metrics: { counter: jest.Mock; gauge: jest.Mock };
  let gauge: { set: jest.Mock; reset: jest.Mock };
  let manager: EntityManager;
  const dispositivo = (
    id: string,
    numeroSerie: string,
    tipo = TipoDispositivo.GPS,
  ): Dispositivo => {
    const d = Dispositivo.criar(numeroSerie, tipo);
    Object.assign(d, { id });
    return d;
  };

  beforeEach(() => {
    manager = {
      query: jest.fn().mockResolvedValue(undefined),
      getRepository: jest.fn().mockReturnValue({
        count: jest.fn().mockResolvedValue(50),
      }),
    } as unknown as EntityManager;
    dispositivos = {
      findByIdsIn: jest.fn(),
      lockDisponivelIn: jest.fn(),
      saveIn: jest.fn(),
      findByNumeroSerie: jest.fn(),
      create: jest.fn(),
      save: jest.fn(),
      list: jest.fn(),
      findById: jest.fn(),
      countByStatus: jest.fn().mockResolvedValue([]),
    };
    reservas = {
      findAtivasPorOrdemIn: jest.fn(),
      saveIn: jest.fn(),
      findAtivasExpiradasIn: jest.fn(),
      findByOrdem: jest.fn(),
      list: jest.fn(),
      listPaginated: jest.fn(),
    };
    perfis = { findTiposIn: jest.fn() };
    gauge = { set: jest.fn(), reset: jest.fn() };
    metrics = {
      counter: jest.fn().mockReturnValue({ inc: jest.fn() }),
      gauge: jest.fn().mockReturnValue(gauge),
    };
    service = new EstoqueService(
      dispositivos as never,
      reservas as never,
      perfis as never,
      metrics as never,
    );
  });

  describe('reservar', () => {
    it('reaproveita reservas ativas da OS (republicação)', async () => {
      reservas.findAtivasPorOrdemIn.mockResolvedValueOnce([
        { dispositivoId: 'd1' },
      ]);
      dispositivos.findByIdsIn.mockResolvedValueOnce([dispositivo('d1', 'S1')]);

      await expect(
        service.reservar(manager, 'os-1', 'perfil-1'),
      ).resolves.toEqual({
        tipo: 'reservado',
        dispositivos: [{ numeroSerie: 'S1', tipo: TipoDispositivo.GPS }],
      });
    });

    it('responde PERFIL_NAO_MAPEADO quando o perfil não tem tipos', async () => {
      reservas.findAtivasPorOrdemIn.mockResolvedValueOnce([]);
      perfis.findTiposIn.mockResolvedValueOnce([]);

      await expect(
        service.reservar(manager, 'os-1', 'perfil-1'),
      ).resolves.toEqual({
        tipo: 'indisponivel',
        motivo: 'PERFIL_NAO_MAPEADO',
        faltantes: [],
      });
    });

    it('responde ESTOQUE_INSUFICIENTE sem mutar dispositivos', async () => {
      reservas.findAtivasPorOrdemIn.mockResolvedValueOnce([]);
      perfis.findTiposIn.mockResolvedValueOnce([
        TipoDispositivo.GPS,
        TipoDispositivo.SENSOR_PRESSAO,
      ]);
      dispositivos.lockDisponivelIn
        .mockResolvedValueOnce(dispositivo('d1', 'S1'))
        .mockResolvedValueOnce(null);

      const resultado = await service.reservar(manager, 'os-1', 'perfil-1');

      expect(resultado).toEqual({
        tipo: 'indisponivel',
        motivo: 'ESTOQUE_INSUFICIENTE',
        faltantes: [TipoDispositivo.SENSOR_PRESSAO],
      });
      expect(dispositivos.saveIn).not.toHaveBeenCalled();
      expect(reservas.saveIn).not.toHaveBeenCalled();
    });

    it('reserva um dispositivo por tipo e cria as reservas', async () => {
      const gps = dispositivo('d1', 'S1', TipoDispositivo.GPS);
      const temp = dispositivo('d2', 'S2', TipoDispositivo.SENSOR_TEMPERATURA);
      reservas.findAtivasPorOrdemIn.mockResolvedValueOnce([]);
      perfis.findTiposIn.mockResolvedValueOnce([
        TipoDispositivo.GPS,
        TipoDispositivo.SENSOR_TEMPERATURA,
      ]);
      dispositivos.lockDisponivelIn
        .mockResolvedValueOnce(gps)
        .mockResolvedValueOnce(temp);
      dispositivos.saveIn.mockImplementation(async (_m, d) => d);
      reservas.saveIn.mockImplementation(async (_m, r) => r);

      const resultado = await service.reservar(manager, 'os-1', 'perfil-1');

      expect(resultado).toEqual({
        tipo: 'reservado',
        dispositivos: [
          { numeroSerie: 'S1', tipo: TipoDispositivo.GPS },
          { numeroSerie: 'S2', tipo: TipoDispositivo.SENSOR_TEMPERATURA },
        ],
      });
      expect(gps.status).toBe(StatusDispositivo.RESERVADO);
      expect(temp.status).toBe(StatusDispositivo.RESERVADO);
      expect(reservas.saveIn).toHaveBeenCalledTimes(2);
      expect(metrics.counter).toHaveBeenCalledWith(
        'trackland_estoque_reservas_total',
        expect.any(String),
      );
    });
  });

  describe('liberarPorOrdem', () => {
    it('libera dispositivos e reservas ativas', async () => {
      const d = dispositivo('d1', 'S1');
      d.reservar();
      const reserva = Reserva.criar('d1', 'os-1', new Date(Date.now() + 1000));
      reservas.findAtivasPorOrdemIn.mockResolvedValueOnce([reserva]);
      dispositivos.findByIdsIn.mockResolvedValueOnce([d]);
      dispositivos.saveIn.mockImplementation(async (_m, item) => item);
      reservas.saveIn.mockImplementation(async (_m, item) => item);

      await expect(service.liberarPorOrdem(manager, 'os-1')).resolves.toBe(1);
      expect(d.status).toBe(StatusDispositivo.DISPONIVEL);
      expect(reserva.status).toBe(StatusReserva.LIBERADA);
    });

    it('é no-op quando não há reservas', async () => {
      reservas.findAtivasPorOrdemIn.mockResolvedValueOnce([]);
      await expect(service.liberarPorOrdem(manager, 'os-1')).resolves.toBe(0);
    });
  });

  describe('expirarReservas', () => {
    it('expira reservas e devolve as OS afetadas', async () => {
      const reserva = Reserva.criar('d1', 'os-1', new Date(Date.now() - 1000));
      reservas.findAtivasExpiradasIn.mockResolvedValueOnce([reserva]);
      dispositivos.findByIdsIn.mockResolvedValueOnce([dispositivo('d1', 'S1')]);
      dispositivos.saveIn.mockImplementation(async (_m, item) => item);
      reservas.saveIn.mockImplementation(async (_m, item) => item);

      const resultado = await service.expirarReservas(manager);

      expect(resultado).toEqual({ total: 1, ordemServicoIds: ['os-1'] });
      expect(reserva.status).toBe(StatusReserva.EXPIRADA);
    });

    it('retorna vazio quando não há reservas vencidas', async () => {
      reservas.findAtivasExpiradasIn.mockResolvedValueOnce([]);
      await expect(service.expirarReservas(manager)).resolves.toEqual({
        total: 0,
        ordemServicoIds: [],
      });
    });
  });

  describe('criarDispositivo', () => {
    it('rejeita numeroSerie duplicado', async () => {
      dispositivos.findByNumeroSerie.mockResolvedValueOnce(
        dispositivo('d1', 'S1'),
      );
      await expect(
        service.criarDispositivo('S1', TipoDispositivo.GPS),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('cria e persiste um novo dispositivo', async () => {
      const d = dispositivo('d1', 'S1');
      dispositivos.findByNumeroSerie.mockResolvedValueOnce(null);
      dispositivos.create.mockReturnValueOnce(d);
      dispositivos.save.mockResolvedValueOnce(d);

      await expect(
        service.criarDispositivo('S1', TipoDispositivo.GPS),
      ).resolves.toBe(d);
    });
  });

  describe('consultas', () => {
    it('lança NotFoundException para dispositivo inexistente', async () => {
      dispositivos.findById.mockResolvedValueOnce(null);
      await expect(service.consultarDispositivo('x')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('lista reservas por OS', async () => {
      reservas.listPaginated.mockResolvedValueOnce({ data: [], meta: {} });
      await expect(
        service.listarReservas({ ordemServicoId: 'os-1', page: 1, limit: 20 }),
      ).resolves.toEqual({ data: [], meta: {} });
    });

    it('lista todas as reservas sem filtro', async () => {
      reservas.listPaginated.mockResolvedValueOnce({ data: [], meta: {} });
      await expect(
        service.listarReservas({ page: 1, limit: 20 }),
      ).resolves.toEqual({ data: [], meta: {} });
    });
  });

  describe('atualizarMetricas', () => {
    it('zera todos os status e aplica os totais', async () => {
      dispositivos.countByStatus.mockResolvedValueOnce([
        { status: StatusDispositivo.DISPONIVEL, total: 5 },
      ]);

      await service.atualizarMetricas();

      expect(gauge.reset).toHaveBeenCalled();
      expect(gauge.set).toHaveBeenCalledWith(
        { status: StatusDispositivo.RESERVADO },
        0,
      );
      expect(gauge.set).toHaveBeenCalledWith(
        { status: StatusDispositivo.DISPONIVEL },
        5,
      );
    });
  });
});
