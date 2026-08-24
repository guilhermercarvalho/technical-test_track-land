import { Injectable } from '@nestjs/common';
import { IPerfilMonitoramentoService } from '../../application/ports/perfil-monitoramento-service.port';

@Injectable()
export class StubPerfilMonitoramentoService implements IPerfilMonitoramentoService {
  async exists(_perfilId: string): Promise<boolean> {
    return true;
  }
}
