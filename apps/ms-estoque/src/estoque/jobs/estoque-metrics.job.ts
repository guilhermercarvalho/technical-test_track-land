import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { EstoqueService } from '../estoque.service';

/** Mantém o gauge `trackland_estoque_dispositivos{status}` atualizado. */
@Injectable()
export class EstoqueMetricsJob implements OnApplicationBootstrap {
  private readonly logger = new Logger(EstoqueMetricsJob.name);

  constructor(private readonly estoque: EstoqueService) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.handle();
  }

  @Interval(15_000)
  async handle(): Promise<void> {
    try {
      await this.estoque.atualizarMetricas();
    } catch (error) {
      this.logger.warn(
        `Falha ao atualizar métricas de estoque: ${(error as Error)?.message ?? error}`,
      );
    }
  }
}
