import { Role } from '@trackland/contracts';
import { OrdensController } from './ordens.controller';
import { OrdensService } from './ordens.service';
import { OrdemServico } from './ordem.entity';
import { HttpIdempotencyService } from '../idempotency/http-idempotency.service';

describe('OrdensController', () => {
  let controller: OrdensController;
  let ordens: {
    criar: jest.Mock;
    criarIn: jest.Mock;
    cancelar: jest.Mock;
    listar: jest.Mock;
    consultar: jest.Mock;
  };
  let idempotency: { execute: jest.Mock };

  const dto = {
    clienteId: '11111111-1111-4111-8111-111111111111',
    veiculoId: '22222222-2222-4222-8222-222222222222',
    perfilMonitoramentoId: '33333333-3333-4333-8333-333333333333',
  };
  const user = {
    sub: 'u-1',
    username: 'dev',
    role: Role.ADMIN,
    isAdmin: true,
  };
  const setHeader = jest.fn();
  const res = { setHeader } as never;

  beforeEach(() => {
    ordens = {
      criar: jest.fn(),
      criarIn: jest.fn(),
      cancelar: jest.fn(),
      listar: jest.fn(),
      consultar: jest.fn(),
    };
    idempotency = { execute: jest.fn() };
    controller = new OrdensController(
      ordens as unknown as OrdensService,
      idempotency as unknown as HttpIdempotencyService,
    );
  });

  it('criar delega para o service com o ator', async () => {
    const os = OrdemServico.criar('c1', 'v1', 'p1');
    ordens.criar.mockResolvedValueOnce(os);
    await expect(controller.criar(dto, user, undefined, res)).resolves.toBe(os);
    expect(ordens.criar).toHaveBeenCalledWith(dto, user);
  });

  it('criar com Idempotency-Key executa dentro do handler transacional', async () => {
    const os = OrdemServico.criar('c1', 'v1', 'p1');
    ordens.criarIn.mockResolvedValueOnce(os);
    idempotency.execute.mockImplementationOnce(
      async (
        _key: string,
        _hash: string,
        handler: (manager: unknown) => Promise<unknown>,
      ) => {
        const body = await handler({});
        return { replayed: false, ...(body as object) };
      },
    );

    await expect(
      controller.criar(dto, user, 'idem-key-123', res),
    ).resolves.toBe(os);
    expect(idempotency.execute).toHaveBeenCalledWith(
      'idem-key-123',
      expect.any(String),
      expect.any(Function),
    );
    expect(ordens.criarIn).toHaveBeenCalledWith({}, dto, user);
    expect(setHeader).toHaveBeenCalledWith('Idempotent-Replayed', 'false');
  });

  it('rejeita Idempotency-Key curta', async () => {
    await expect(controller.criar(dto, user, 'short', res)).rejects.toThrow(
      /entre 8 e 128/,
    );
  });

  it('cancelar delega para o service com o id e o ator', async () => {
    ordens.cancelar.mockResolvedValueOnce(undefined);
    await controller.cancelar('os-1', user);
    expect(ordens.cancelar).toHaveBeenCalledWith('os-1', user);
  });

  it('listar delega para o service com filtro e ator', async () => {
    const filtro = { page: 1, limit: 20 };
    const pagina = {
      data: [],
      meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
    };
    ordens.listar.mockResolvedValueOnce(pagina);
    await expect(controller.listar(filtro, user)).resolves.toEqual(pagina);
    expect(ordens.listar).toHaveBeenCalledWith(filtro, user);
  });

  it('consultar delega para o service com o id e o ator', async () => {
    ordens.consultar.mockResolvedValueOnce(null);
    await controller.consultar('os-1', user);
    expect(ordens.consultar).toHaveBeenCalledWith('os-1', user);
  });
});
