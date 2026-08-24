import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectEntityManager } from '@nestjs/typeorm';
import {
  createEnvelope,
  OutboxMessage,
  OutboxStatus,
  RK,
} from '@trackland/shared/messaging';
import { EntityManager, In } from 'typeorm';
import { OrdemServico } from '../../domain/entities/ordem-servico.entity';import { StatusOS } from '../../domain/value-objects/status-os.enum';
import { DisponibilidadeEstoqueRecord } from '../persistence/disponibilidade-estoque-record.entity';

const INTERVALO_MINIMO_REAVALIACAO_MS = 60_000; // máx. 1 reavaliação por OS/minuto

/**
 * E5 (Spec 4 §4.7): reverificação de OS PENDENTE_ESTOQUE.
 * - cron 5s;
 * - grava OUTBOX os.criada com envelope canônico → fluxo feliz reusa tudo;
 * - máx. 1 reavaliação por OS/minuto;
 * - marca records como processados (idempotente).
 */
@Injectable()
export class EstoqueReverificacaoJob {
  private readonly logger = new Logger(EstoqueReverificacaoJob.name);

  constructor(
    @InjectEntityManager()
    private readonly entityManager: EntityManager,
  ) {}

  @Cron('*/5 * * * * *')
  async verificarPendentes() {
    const agora = new Date();
    const limite = new Date(agora.getTime() - INTERVALO_MINIMO_REAVALIACAO_MS);

    // Records não processados, com no mínimo 60s desde o estoque.disponivel
    const records = await this.entityManager.find(DisponibilidadeEstoqueRecord, {
      where: { processado: false },
      order: { dataHora: 'ASC' },
    });
    const elegiveis = records.filter((r) => r.dataHora <= limite);

    if (elegiveis.length === 0) {
      return;
    }

    const ordensIds = [...new Set(elegiveis.map((r) => r.ordemServicoId))];
    const pendentes = await this.entityManager.find(OrdemServico, {
      where: { id: In(ordensIds), status: StatusOS.PENDENTE_ESTOQUE },
    });

    for (const os of pendentes) {
      try {
        await this.entityManager.transaction(async (manager) => {
          const outbox = new OutboxMessage();
          outbox.type = 'OrdemServicoCriadaEvent';
          outbox.payload = createEnvelope(RK.OS_CRIADA, {
            ordemServicoId: os.id,
            clienteId: os.clienteId,
            veiculoId: os.veiculoId,
            perfilMonitoramentoId: os.perfilMonitoramentoId,
          }) as unknown as Record<string, unknown>;
          outbox.status = OutboxStatus.PENDING;
          outbox.routingKey = RK.OS_CRIADA;
          await manager.save(outbox);

          await manager
            .createQueryBuilder()
            .update(DisponibilidadeEstoqueRecord)
            .set({ processado: true })
            .where('ordemServicoId = :osId AND processado = false', { osId: os.id })
            .execute();
        });
        this.logger.log(`Re-verificação enfileirada para OS ${os.id}`);
      } catch (error) {
        this.logger.error(
          `Falha ao agendar re-verificação da OS ${os.id}: ${(error as Error).message}`,
        );
      }
    }
  }
}
