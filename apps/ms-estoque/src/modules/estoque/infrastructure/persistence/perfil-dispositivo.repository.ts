import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TipoDispositivo } from '../../domain/value-objects/tipo-dispositivo.enum';
import { PerfilDispositivoEntity } from './perfil-dispositivo.entity';

@Injectable()
export class PerfilDispositivoRepository {
  constructor(
    @InjectRepository(PerfilDispositivoEntity)
    private readonly repo: Repository<PerfilDispositivoEntity>,
  ) { }

  async buscarTiposPorPerfil(perfilMonitoramentoId: string): Promise<TipoDispositivo[]> {
    const registros = await this.repo.find({
      where: { perfilMonitoramentoId },
    });
    return registros.map(r => r.tipoDispositivo);
  }
}
