import { Inject, Injectable } from '@nestjs/common';
import { Dispositivo } from '../entities/dispositivo.entity';
import type { IDispositivoRepository } from '../repositories/dispositivo.repository.interface';
import { TipoDispositivo } from '../value-objects/tipo-dispositivo.enum';

export interface DisponibilidadeResult {
  disponivel: boolean;
  dispositivos?: Dispositivo[];
  faltantes?: TipoDispositivo[];
}

@Injectable()
export class VerificarDisponibilidadeService {
  constructor(
    @Inject('IDispositivoRepository') private readonly dispositivoRepo: IDispositivoRepository,
  ) {}

  async verificar(tiposExigidos: TipoDispositivo[]): Promise<DisponibilidadeResult> {
    const dispositivos = await this.dispositivoRepo.findDisponiveisPorTipo(tiposExigidos);
    const faltantes: TipoDispositivo[] = [];

    for (const tipo of tiposExigidos) {
      const count = dispositivos.filter(d => d.tipo === tipo).length;
      if (count === 0) {
        faltantes.push(tipo);
      }
    }

    if (faltantes.length === 0) {
      return { disponivel: true, dispositivos };
    }
    return { disponivel: false, faltantes };
  }
}
