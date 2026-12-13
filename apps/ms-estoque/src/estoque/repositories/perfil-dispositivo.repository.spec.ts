import { TipoDispositivo } from '@trackland/contracts';
import { PerfilDispositivoRepository } from './perfil-dispositivo.repository';

describe('PerfilDispositivoRepository', () => {
  let repository: PerfilDispositivoRepository;
  let typeormRepo: {
    find: jest.Mock;
    count: jest.Mock;
    findOne: jest.Mock;
    save: jest.Mock;
    create: jest.Mock;
  };

  beforeEach(() => {
    typeormRepo = {
      find: jest.fn(),
      count: jest.fn(),
      findOne: jest.fn(),
      save: jest.fn(),
      create: jest.fn(),
    };
    repository = new PerfilDispositivoRepository(typeormRepo as never);
  });

  it('findTiposIn deduplica tipos do perfil', async () => {
    const find = jest
      .fn()
      .mockResolvedValueOnce([
        { tipoDispositivo: TipoDispositivo.GPS },
        { tipoDispositivo: TipoDispositivo.GPS },
        { tipoDispositivo: TipoDispositivo.SENSOR_TEMPERATURA },
      ]);
    const manager = { getRepository: () => ({ find }) };

    await expect(
      repository.findTiposIn(manager as never, 'p1'),
    ).resolves.toEqual([
      TipoDispositivo.GPS,
      TipoDispositivo.SENSOR_TEMPERATURA,
    ]);
  });

  it('count delega', async () => {
    typeormRepo.count.mockResolvedValueOnce(4);
    await expect(repository.count()).resolves.toBe(4);
  });

  it('seed insere apenas combinações inexistentes', async () => {
    typeormRepo.findOne
      .mockResolvedValueOnce({ id: 'existente' })
      .mockResolvedValueOnce(null);
    typeormRepo.create.mockReturnValueOnce({ id: 'novo' });
    typeormRepo.save.mockResolvedValueOnce({ id: 'novo' });

    const inserted = await repository.seed('p1', [
      TipoDispositivo.GPS,
      TipoDispositivo.SENSOR_TEMPERATURA,
    ]);

    expect(inserted).toBe(1);
    expect(typeormRepo.save).toHaveBeenCalledTimes(1);
  });
});
