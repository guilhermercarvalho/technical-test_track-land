import { TipoDispositivo } from '@trackland/contracts';
import { EstoqueSeeder } from './estoque.seeder';
import { DispositivoRepository } from './repositories/dispositivo.repository';
import { PerfilDispositivoRepository } from './repositories/perfil-dispositivo.repository';

describe('EstoqueSeeder', () => {
  let seeder: EstoqueSeeder;
  let config: { get: jest.Mock };
  let dispositivos: {
    findByNumeroSerie: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
  };
  let perfis: { seed: jest.Mock };

  const valores: Record<string, unknown> = {
    ESTOQUE_SEED: 'true',
    ESTOQUE_SEED_POR_TIPO: 1,
  };

  beforeEach(() => {
    config = {
      get: jest.fn(
        (chave: string, fallback: unknown) => valores[chave] ?? fallback,
      ),
    };
    dispositivos = {
      findByNumeroSerie: jest.fn().mockResolvedValue(null),
      create: jest.fn((numeroSerie, tipo) => ({ numeroSerie, tipo })),
      save: jest.fn().mockResolvedValue(undefined),
    };
    perfis = { seed: jest.fn().mockResolvedValue(0) };
    seeder = new EstoqueSeeder(
      config as never,
      dispositivos as unknown as DispositivoRepository,
      perfis as unknown as PerfilDispositivoRepository,
    );
  });

  it('não semeia quando ESTOQUE_SEED=false', async () => {
    valores.ESTOQUE_SEED = 'false';
    await seeder.onApplicationBootstrap();
    expect(perfis.seed).not.toHaveBeenCalled();
    valores.ESTOQUE_SEED = 'true';
  });

  it('cria perfis e um dispositivo por tipo configurado', async () => {
    await seeder.onApplicationBootstrap();

    expect(perfis.seed).toHaveBeenCalledTimes(2);
    expect(dispositivos.create).toHaveBeenCalledTimes(3);
    expect(dispositivos.create).toHaveBeenCalledWith(
      `SEED-${TipoDispositivo.GPS}-0001`,
      TipoDispositivo.GPS,
    );
  });

  it('não recria dispositivos já existentes', async () => {
    dispositivos.findByNumeroSerie.mockResolvedValue({ id: 'existente' });

    await seeder.onApplicationBootstrap();

    expect(dispositivos.save).not.toHaveBeenCalled();
  });
});
