import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';
import { buildPaginated, Paginated, StatusOS } from '@trackland/contracts';
import { OrdemServico } from './ordem.entity';

export interface FiltroOrdens {
  clienteId?: string;
  status?: StatusOS;
  page: number;
  limit: number;
}

@Injectable()
export class OrdensRepository {
  constructor(
    @InjectRepository(OrdemServico)
    private readonly repo: Repository<OrdemServico>,
  ) {}

  create(data: {
    clienteId: string;
    veiculoId: string;
    perfilMonitoramentoId: string;
  }): OrdemServico {
    return OrdemServico.criar(
      data.clienteId,
      data.veiculoId,
      data.perfilMonitoramentoId,
    );
  }

  save(os: OrdemServico): Promise<OrdemServico> {
    return this.repo.save(os);
  }

  findById(id: string): Promise<OrdemServico | null> {
    return this.repo.findOne({ where: { id } });
  }

  findByIdOrThrow(id: string): Promise<OrdemServico> {
    return this.repo.findOne({ where: { id } }).then((os) => {
      if (!os) {
        throw new NotFoundException(`Ordem de serviço ${id} não encontrada`);
      }
      return os;
    });
  }

  /** Variantes transacionais (compartilham a transação da idempotência). */
  repoFor(manager: EntityManager): Repository<OrdemServico> {
    return manager.getRepository(OrdemServico);
  }

  findByIdOrThrowIn(manager: EntityManager, id: string): Promise<OrdemServico> {
    return manager
      .getRepository(OrdemServico)
      .findOne({ where: { id } })
      .then((os) => {
        if (!os) {
          throw new NotFoundException(`Ordem de serviço ${id} não encontrada`);
        }
        return os;
      });
  }

  saveIn(manager: EntityManager, os: OrdemServico): Promise<OrdemServico> {
    return manager.getRepository(OrdemServico).save(os);
  }

  findByStatus(status: StatusOS): Promise<OrdemServico[]> {
    return this.repo.find({ where: { status } });
  }

  findByStatuses(statuses: StatusOS[]): Promise<OrdemServico[]> {
    return this.repo.find({ where: { status: In(statuses) } });
  }

  list(): Promise<OrdemServico[]> {
    return this.repo.find({ order: { criadoEm: 'DESC' } });
  }

  async listPaginated(filtro: FiltroOrdens): Promise<Paginated<OrdemServico>> {
    const qb = this.repo
      .createQueryBuilder('os')
      .orderBy('os.criadoEm', 'DESC')
      .skip((filtro.page - 1) * filtro.limit)
      .take(filtro.limit);

    if (filtro.clienteId) {
      qb.andWhere('os.clienteId = :clienteId', {
        clienteId: filtro.clienteId,
      });
    }
    if (filtro.status) {
      qb.andWhere('os.status = :status', { status: filtro.status });
    }

    const [data, total] = await qb.getManyAndCount();
    return buildPaginated(data, total, filtro.page, filtro.limit);
  }

  countByStatus(): Promise<{ status: StatusOS; total: number }[]> {
    return this.repo
      .createQueryBuilder('os')
      .select('os.status', 'status')
      .addSelect('COUNT(*)::int', 'total')
      .groupBy('os.status')
      .getRawMany<{ status: StatusOS; total: number }>();
  }
}
