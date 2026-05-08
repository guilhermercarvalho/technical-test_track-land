import { Injectable, Logger } from '@nestjs/common';
import { InjectEntityManager } from '@nestjs/typeorm';
import { EntityManager } from 'typeorm';
import { IEventHandler } from '../../../application/ports/event-handler.port';
import { EstoqueDisponivelNovamente } from '../../../domain/events/estoque-disponivel-novamente.event';
import { DisponibilidadeEstoqueRecord } from '../../persistence/disponibilidade-estoque-record.entity';

@Injectable()
export class EstoqueDisponivelNovamenteHandler implements IEventHandler<EstoqueDisponivelNovamente> {
  private readonly logger = new Logger(EstoqueDisponivelNovamenteHandler.name);

  constructor(
    @InjectEntityManager()
    private readonly entityManager: EntityManager,
  ) { }

  async handle(event: EstoqueDisponivelNovamente): Promise<void> {
    const record = new DisponibilidadeEstoqueRecord();
    record.ordemServicoId = event.aggregateId;
    await this.entityManager.save(record);
    this.logger.log(`Disponibilidade registrada para OS ${event.aggregateId}`);
  }
}
