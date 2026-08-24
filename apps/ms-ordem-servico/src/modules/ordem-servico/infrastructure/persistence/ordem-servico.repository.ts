import { OrdemServico } from '@domain/entities/ordem-servico.entity';
import { IOrdemServicoRepository } from '@domain/repositories/ordem-servico.repository.interface';
import { Injectable } from '@nestjs/common';
import { InjectEntityManager } from '@nestjs/typeorm';
import { EntityManager } from 'typeorm';
import {
  createEnvelope,
  OutboxMessage,
  OutboxStatus,
} from '@trackland/shared/messaging';

@Injectable()
export class OrdemServicoRepository implements IOrdemServicoRepository {
  constructor(
    @InjectEntityManager()
    private readonly entityManager: EntityManager,
  ) { }

  /**
   * ⭐ C1 (Spec 4 §4.1): fail-fast — evento de domínio SEM routingKey explícita
   * é bug de programação e NUNCA pode gerar outbox com routingKey vazia.
   * Payload do outbox é o ENVELOPE canônico (Spec 3 §3.5), eliminando M6.
   */
  async save(orm: OrdemServico, eventoDominio?: any, routingKey?: string): Promise<OrdemServico> {
    return this.entityManager.transaction(async (manager) => {
      const saved = await manager.save(orm);

      if (eventoDominio) {
        if (!routingKey) {
          throw new Error(
            `BUG: evento ${eventoDominio.constructor?.name ?? 'desconhecido'} sem routingKey ` +
              `(OS ${orm.id}). Outbox recusado — mensagens sem rk vão para a DLQ terminal.`,
          );
        }
        const outbox = new OutboxMessage();
        outbox.type = eventoDominio.constructor.name;
        outbox.payload = createEnvelope(routingKey, {
          ordemServicoId: orm.id,
          clienteId: orm.clienteId,
          veiculoId: orm.veiculoId,
          perfilMonitoramentoId: orm.perfilMonitoramentoId,
        }) as unknown as Record<string, unknown>;
        outbox.status = OutboxStatus.PENDING;
        outbox.routingKey = routingKey;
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

  async remover(id: string): Promise<void> {
    await this.entityManager.delete(OrdemServico, id);
  }
}
