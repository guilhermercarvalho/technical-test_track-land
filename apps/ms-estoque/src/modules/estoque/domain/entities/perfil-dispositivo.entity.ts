import { randomUUID } from 'crypto';
import { TipoDispositivo } from '../value-objects/tipo-dispositivo.enum';

export class PerfilDispositivo {
  private constructor(
    public readonly id: string,
    public readonly perfilMonitoramentoId: string,
    public readonly tipoDispositivo: TipoDispositivo,
  ) {}

  static criar(perfilMonitoramentoId: string, tipoDispositivo: TipoDispositivo): PerfilDispositivo {
    return new PerfilDispositivo(randomUUID(), perfilMonitoramentoId, tipoDispositivo);
  }
}
