import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { TipoDispositivo } from '@trackland/contracts';
import { PerfilDispositivo } from '../entities/perfil-dispositivo.entity';

@Injectable()
export class PerfilDispositivoRepository {
  constructor(
    @InjectRepository(PerfilDispositivo)
    private readonly repo: Repository<PerfilDispositivo>,
  ) {}

  async findTiposIn(
    manager: EntityManager,
    perfilMonitoramentoId: string,
  ): Promise<TipoDispositivo[]> {
    const rows = await manager.getRepository(PerfilDispositivo).find({
      where: { perfilMonitoramentoId },
      order: { tipoDispositivo: 'ASC' },
    });
    return [...new Set(rows.map((row) => row.tipoDispositivo))];
  }

  count(): Promise<number> {
    return this.repo.count();
  }

  async seed(
    perfilMonitoramentoId: string,
    tipos: TipoDispositivo[],
  ): Promise<number> {
    let inserted = 0;
    for (const tipoDispositivo of tipos) {
      const exists = await this.repo.findOne({
        where: { perfilMonitoramentoId, tipoDispositivo },
      });
      if (!exists) {
        await this.repo.save(
          this.repo.create({ perfilMonitoramentoId, tipoDispositivo }),
        );
        inserted++;
      }
    }
    return inserted;
  }
}
