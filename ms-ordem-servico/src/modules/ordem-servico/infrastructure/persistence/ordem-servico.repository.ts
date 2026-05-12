import { OrdemServico } from '@domain/entities/ordem-servico.entity';
import { IOrdemServicoRepository } from '@domain/repositories/ordem-servico.repository.interface';
import { Injectable } from '@nestjs/common';
import { InjectEntityManager } from '@nestjs/typeorm';
import { EntityManager } from 'typeorm';
import { OutboxMessage, OutboxStatus } from './outbox-message.entity';

@Injectable()
export class OrdemServicoRepository implements IOrdemServicoRepository {
  constructor(
    @InjectEntityManager()
    private readonly entityManager: EntityManager,
  ) { }

  async save(orm: OrdemServico, eventoDominio?: any): Promise<OrdemServico> {
    return this.entityManager.transaction(async (manager) => {
      const saved = await manager.save(orm);

      if (eventoDominio) {
        const outbox = new OutboxMessage();
        outbox.type = eventoDominio.constructor.name;
        outbox.payload = JSON.stringify(eventoDominio);
        outbox.status = OutboxStatus.PENDING;
        await manager.save(outbox);
      }

      orm.clearDomainEvents();

      return saved;
    });
  }

  async findById(id: string): Promise<OrdemServico | null> {
    return this.entityManager.findOne(OrdemServico, { where: { id } });
  }

  async findByClienteId(clienteId: string, status?: string): Promise<OrdemServico[]> {
    const where: any = { clienteId };
    if (status) {
      where.status = status;
    }
    return this.entityManager.find(OrdemServico, { where });
  }
}
