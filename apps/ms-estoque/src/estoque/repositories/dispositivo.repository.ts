import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';
import {
  buildPaginated,
  Paginated,
  StatusDispositivo,
  TipoDispositivo,
} from '@trackland/contracts';
import { Dispositivo } from '../entities/dispositivo.entity';

export interface FiltroDispositivo {
  status?: StatusDispositivo;
  tipo?: TipoDispositivo;
  page: number;
  limit: number;
}

@Injectable()
export class DispositivoRepository {
  constructor(
    @InjectRepository(Dispositivo)
    private readonly repo: Repository<Dispositivo>,
  ) {}

  create(
    numeroSerie: string,
    tipo: TipoDispositivo,
    especificacoes: Record<string, unknown> | null = null,
  ): Dispositivo {
    return Dispositivo.criar(numeroSerie, tipo, especificacoes);
  }

  save(dispositivo: Dispositivo): Promise<Dispositivo> {
    return this.repo.save(dispositivo);
  }

  saveIn(
    manager: EntityManager,
    dispositivo: Dispositivo,
  ): Promise<Dispositivo> {
    return manager.getRepository(Dispositivo).save(dispositivo);
  }

  findById(id: string): Promise<Dispositivo | null> {
    return this.repo.findOne({ where: { id } });
  }

  findByNumeroSerie(numeroSerie: string): Promise<Dispositivo | null> {
    return this.repo.findOne({ where: { numeroSerie } });
  }

  list(
    filtro: FiltroDispositivo = { page: 1, limit: 20 },
  ): Promise<Dispositivo[]> {
    const where: Record<string, unknown> = {};
    if (filtro.status) where.status = filtro.status;
    if (filtro.tipo) where.tipo = filtro.tipo;
    return this.repo.find({ where, order: { criadoEm: 'ASC' } });
  }

  async listPaginated(
    filtro: FiltroDispositivo,
  ): Promise<Paginated<Dispositivo>> {
    const qb = this.repo
      .createQueryBuilder('d')
      .orderBy('d.criadoEm', 'ASC')
      .skip((filtro.page - 1) * filtro.limit)
      .take(filtro.limit);

    if (filtro.status) {
      qb.andWhere('d.status = :status', { status: filtro.status });
    }
    if (filtro.tipo) {
      qb.andWhere('d.tipo = :tipo', { tipo: filtro.tipo });
    }

    const [data, total] = await qb.getManyAndCount();
    return buildPaginated(data, total, filtro.page, filtro.limit);
  }

  findByIdsIn(manager: EntityManager, ids: string[]): Promise<Dispositivo[]> {
    if (ids.length === 0) return Promise.resolve([]);
    return manager.getRepository(Dispositivo).find({ where: { id: In(ids) } });
  }

  /**
   * Bloqueia UM dispositivo disponível do tipo pedido usando
   * `FOR UPDATE SKIP LOCKED`.
   *
   * O `.limit(1)` é obrigatório: `getOne()` do TypeORM não adiciona LIMIT
   * quando há lock, e sem ele o `FOR UPDATE` bloquearia TODAS as linhas do
   * tipo — consumidores concorrentes receberiam `SKIP LOCKED` em tudo e
   * responderiam estoque insuficiente com estoque disponível.
   */
  lockDisponivelIn(
    manager: EntityManager,
    tipo: TipoDispositivo,
  ): Promise<Dispositivo | null> {
    return manager
      .createQueryBuilder(Dispositivo, 'd')
      .setLock('pessimistic_write')
      .setOnLocked('skip_locked')
      .where('d.status = :status', { status: StatusDispositivo.DISPONIVEL })
      .andWhere('d.tipo = :tipo', { tipo })
      .orderBy('d.criadoEm', 'ASC')
      .limit(1)
      .getOne();
  }

  countByStatus(): Promise<{ status: StatusDispositivo; total: number }[]> {
    return this.repo
      .createQueryBuilder('d')
      .select('d.status', 'status')
      .addSelect('COUNT(*)::int', 'total')
      .groupBy('d.status')
      .getRawMany<{ status: StatusDispositivo; total: number }>();
  }
}
