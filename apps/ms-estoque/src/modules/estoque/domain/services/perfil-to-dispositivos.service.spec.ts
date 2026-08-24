import { PerfilNaoMapeadoException } from '../exceptions/estoque.exception';
import { PerfilToDispositivosService } from './perfil-to-dispositivos.service';

describe('PerfilToDispositivosService (C3)', () => {
  it('perfil sem tipos mapeados → PerfilNaoMapeadoException (resposta de negócio)', async () => {
    const repo = { buscarTiposPorPerfil: jest.fn().mockResolvedValue([]) };
    const service = new PerfilToDispositivosService(repo as any);

    await expect(service.buscarTipos('perfil-x')).rejects.toBeInstanceOf(
      PerfilNaoMapeadoException,
    );
  });

  it('perfil mapeado → retorna tipos', async () => {
    const repo = { buscarTiposPorPerfil: jest.fn().mockResolvedValue(['GPS']) };
    const service = new PerfilToDispositivosService(repo as any);

    await expect(service.buscarTipos('perfil-ok')).resolves.toEqual(['GPS']);
  });
});
