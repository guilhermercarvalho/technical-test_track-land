import { Injectable } from '@nestjs/common';
import { IClienteService } from '../../application/ports/cliente-service.port';

@Injectable()
export class StubClienteService implements IClienteService {
  async exists(_clienteId: string): Promise<boolean> {
    return true;
  }
}
