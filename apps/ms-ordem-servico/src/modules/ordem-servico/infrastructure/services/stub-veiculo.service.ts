import { Injectable } from '@nestjs/common';
import { IVeiculoService } from '../../application/ports/veiculo-service.port';

@Injectable()
export class StubVeiculoService implements IVeiculoService {
  async exists(_veiculoId: string): Promise<boolean> {
    return true;
  }
}
