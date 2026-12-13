import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { OrdensService } from './ordens.service';

/**
 * Reconciliação periódica: reanuncia 'ordem.criada' para OS ainda não
 * alocadas (CRIADA ou PENDENTE). Garante convergência mesmo se o publish
 * original falhou e dá nova chance ao estoque após indisponibilidade.
 */
@Injectable()
export class ReconciliaNaoAlocadasJob {
  private readonly logger = new Logger(ReconciliaNaoAlocadasJob.name);

  constructor(private readonly ordens: OrdensService) {}

  @Cron(CronExpression.EVERY_30_SECONDS)
  async handle(): Promise<void> {
    try {
      await this.ordens.reconciliarNaoAlocadas();
    } catch (error) {
      this.logger.error(
        `Falha na reconciliação: ${(error as Error)?.message ?? error}`,
      );
    }
  }
}
