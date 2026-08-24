import { Inject, Injectable } from '@nestjs/common';
import { PerfilDispositivoRepository } from '../../infrastructure/persistence/perfil-dispositivo.repository';
import { TipoDispositivo } from '../value-objects/tipo-dispositivo.enum';
import { PerfilNaoMapeadoException } from '../exceptions/estoque.exception';

@Injectable()
export class PerfilToDispositivosService {
  constructor(
    private readonly perfilRepo: PerfilDispositivoRepository,
  ) {}

  async buscarTipos(perfilMonitoramentoId: string): Promise<TipoDispositivo[]> {
    const tipos = await this.perfilRepo.buscarTiposPorPerfil(perfilMonitoramentoId);
    if (tipos.length === 0) {
      throw new PerfilNaoMapeadoException(perfilMonitoramentoId); // C3: resposta de negócio
    }
    return tipos;
  }
}
