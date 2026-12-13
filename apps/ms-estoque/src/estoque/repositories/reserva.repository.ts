import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { buildPaginated, Paginated, StatusReserva } from '@trackland/contracts';
import { Reserva } from '../entities/reserva.entity';

export interface FiltroReserva {
  ordemServicoId?: string;
  status?: StatusReserva;
  page: number;
  limit: number;
}

@Injectable()
export class ReservaRepository {
  constructor(
    @InjectRepository(Reserva)
    private readonly repo: Repository<Reserva>,
  ) {}

  saveIn(manager: EntityManager, reserva: Reserva): Promise<Reserva> {
    return manager.getRepository(Reserva).save(reserva);
  }

  /** Reservas ativas da OS, com lock para evitar liberação concorrente. */
  findAtivasPorOrdemIn(
    manager: EntityManager,
    ordemServicoId: string,
  ): Promise<Reserva[]> {
    return manager
      .createQueryBuilder(Reserva, 'r')
      .setLock('pessimistic_write')
      .where('r.ordemServicoId = :ordemServicoId', { ordemServicoId })
      .andWhere('r.status = :status', { status: StatusReserva.ATIVA })
      .getMany();
  }

  /** Reservas ativas expiradas (lock para expiração concorrente). */
  findAtivasExpiradasIn(manager: EntityManager, now: Date): Promise<Reserva[]> {
    return manager
      .createQueryBuilder(Reserva, 'r')
      .setLock('pessimistic_write')
      .where('r.status = :status', { status: StatusReserva.ATIVA })
      .andWhere('r.expiraEm <= :now', { now })
      .getMany();
  }

  findByOrdem(ordemServicoId: string): Promise<Reserva[]> {
    return this.repo.find({
      where: { ordemServicoId },
      order: { criadoEm: 'DESC' },
    });
  }

  list(): Promise<Reserva[]> {
    return this.repo.find({ order: { criadoEm: 'DESC' } });
  }

  async listPaginated(filtro: FiltroReserva): Promise<Paginated<Reserva>> {
    const qb = this.repo
      .createQueryBuilder('r')
      .orderBy('r.criadoEm', 'DESC')
      .skip((filtro.page - 1) * filtro.limit)
      .take(filtro.limit);

    if (filtro.ordemServicoId) {
      qb.andWhere('r.ordemServicoId = :ordemServicoId', {
        ordemServicoId: filtro.ordemServicoId,
      });
    }
    if (filtro.status) {
      qb.andWhere('r.status = :status', { status: filtro.status });
    }

    const [data, total] = await qb.getManyAndCount();
    return buildPaginated(data, total, filtro.page, filtro.limit);
  }
}
