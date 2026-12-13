import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import { ROUTING_KEYS } from '@trackland/contracts';
import { OutboxService } from '@trackland/shared';
import { EstoqueService } from '../estoque.service';

/**
 * Libera reservas vencidas e enfileira o aviso ao ms-ordem-servico no outbox,
 * tudo na mesma transação.
 */
@Injectable()
export class ReservaExpiradaJob {
  private readonly logger = new Logger(ReservaExpiradaJob.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly estoque: EstoqueService,
    private readonly outbox: OutboxService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async handle(): Promise<void> {
    try {
      const resultado = await this.dataSource.transaction(async (manager) => {
        const expiracao = await this.estoque.expirarReservas(manager);

        for (const ordemServicoId of expiracao.ordemServicoIds) {
          await this.outbox.enqueue(manager, {
            routingKey: ROUTING_KEYS.ESTOQUE_INDISPONIVEL,
            aggregateId: ordemServicoId,
            payload: {
              ordemServicoId,
              motivo: 'RESERVA_EXPIRADA',
              dispositivosFaltantes: [],
            },
          });
        }

        return expiracao;
      });

      if (resultado.total > 0) {
        await this.estoque.atualizarMetricas();
      }
    } catch (error) {
      this.logger.error(
        `Falha ao expirar reservas: ${(error as Error)?.message ?? error}`,
      );
    }
  }
}
