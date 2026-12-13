import { TipoDispositivo } from '@trackland/contracts';
import { DispositivosController } from './dispositivos.controller';
import { EstoqueService } from '../estoque.service';

describe('DispositivosController', () => {
  let controller: DispositivosController;
  let estoque: {
    listarDispositivos: jest.Mock;
    consultarDispositivo: jest.Mock;
    criarDispositivo: jest.Mock;
  };

  beforeEach(() => {
    estoque = {
      listarDispositivos: jest.fn(),
      consultarDispositivo: jest.fn(),
      criarDispositivo: jest.fn(),
    };
    controller = new DispositivosController(
      estoque as unknown as EstoqueService,
    );
  });

  it('listar delega com filtro', async () => {
    estoque.listarDispositivos.mockResolvedValueOnce([]);
    await expect(
      controller.listar({ tipo: TipoDispositivo.GPS, page: 1, limit: 20 }),
    ).resolves.toEqual([]);
  });

  it('consultar delega com o id', async () => {
    await controller.consultar('d1');
    expect(estoque.consultarDispositivo).toHaveBeenCalledWith('d1');
  });

  it('criar delega e usa especificações nulas por padrão', async () => {
    await controller.criar(
      { numeroSerie: 'S1', tipo: TipoDispositivo.GPS },
      {} as never,
    );
    expect(estoque.criarDispositivo).toHaveBeenCalledWith(
      'S1',
      TipoDispositivo.GPS,
      null,
      {},
    );
  });

  it('criar passa especificações quando informadas', async () => {
    await controller.criar(
      {
        numeroSerie: 'S2',
        tipo: TipoDispositivo.GPS,
        especificacoes: { modelo: 'X' },
      },
      {} as never,
    );
    expect(estoque.criarDispositivo).toHaveBeenCalledWith(
      'S2',
      TipoDispositivo.GPS,
      { modelo: 'X' },
      {},
    );
  });
});
