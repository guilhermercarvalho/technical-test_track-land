import { ReservasController } from './reservas.controller';
import { EstoqueService } from '../estoque.service';

describe('ReservasController', () => {
  it('lista reservas por OS', async () => {
    const estoque = { listarReservas: jest.fn().mockResolvedValueOnce([]) };
    const controller = new ReservasController(
      estoque as unknown as EstoqueService,
    );

    const filtro = { ordemServicoId: 'os-1', page: 1, limit: 20 };
    await expect(controller.listar(filtro)).resolves.toEqual([]);
    expect(estoque.listarReservas).toHaveBeenCalledWith(filtro);
  });

  it('lista todas as reservas sem filtro', async () => {
    const estoque = { listarReservas: jest.fn().mockResolvedValueOnce([]) };
    const controller = new ReservasController(
      estoque as unknown as EstoqueService,
    );

    const filtro = { page: 1, limit: 20 };
    await controller.listar(filtro);
    expect(estoque.listarReservas).toHaveBeenCalledWith(filtro);
  });
});
