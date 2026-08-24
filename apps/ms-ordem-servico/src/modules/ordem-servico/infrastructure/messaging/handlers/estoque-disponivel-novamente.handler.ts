import { EstoqueDisponivelNovamenteEventDto } from '@application/ports/estoque-event-dtos';
import { IEventHandler } from '@application/ports/event-handler.port';
import { DisponibilidadeEstoqueRecord } from '@infrastructure/persistence/disponibilidade-estoque-record.entity';
import { Injectable, Logger } from '@nestjs/common';
import { InjectEntityManager } from '@nestjs/typeorm';
import { EntityManager, In } from 'typeorm';
import { OrdemServico } from '../../../domain/entities/ordem-servico.entity';
import { StatusOS } from '../../../domain/value-objects/status-os.enum';

@Injectable()
export class EstoqueDisponivelNovamenteHandler implements IEventHandler<EstoqueDisponivelNovamenteEventDto> {
  private readonly logger = new Logger(EstoqueDisponivelNovamenteHandler.name);

  constructor(@InjectEntityManager() private readonly em: EntityManager) { }

  async handle(event: EstoqueDisponivelNovamenteEventDto): Promise<void> {
    // Spec 4 §4.7 (E5): disponibilidade específica registra só a OS indicada;
    // disponibilidade GENÉRICA (dispositivo criado/liberado sem origem)
    // torna elegíveis TODAS as OS PENDENTE_ESTOQUE para reavaliação.
    const alvos = event.ordemServicoId
      ? [event.ordemServicoId]
      : (
          await this.em.find(OrdemServico, {
            where: { status: StatusOS.PENDENTE_ESTOQUE },
            select: ['id'],
          })
        ).map((os) => os.id);

    if (alvos.length === 0) {
      this.logger.log('Evento de disponibilidade geral sem OS pendentes');
      return;
    }

    // Dedup: ignora OS que já possuem record não processado
    const jaPendentes = await this.em.find(DisponibilidadeEstoqueRecord, {
      where: { processado: false, ordemServicoId: In(alvos) },
      select: ['ordemServicoId'],
    });
    const jaSet = new Set(jaPendentes.map((r) => r.ordemServicoId));
    const novos = alvos.filter((id) => !jaSet.has(id));

    for (const ordemServicoId of novos) {
      const record = new DisponibilidadeEstoqueRecord();
      record.ordemServicoId = ordemServicoId;
      await this.em.save(record);
    }
    this.logger.log(
      event.ordemServicoId
        ? `Disponibilidade registrada para OS ${event.ordemServicoId}`
        : `Disponibilidade geral: ${novos.length} OS pendentes elegíveis para reavaliação`,
    );
  }
}
