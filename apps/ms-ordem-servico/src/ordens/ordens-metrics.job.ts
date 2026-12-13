import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { OrdensService } from './ordens.service';

/** Mantém o gauge `trackland_ordens_servico{status}` atualizado. */
@Injectable()
export class OrdensMetricsJob implements OnApplicationBootstrap {
  private readonly logger = new Logger(OrdensMetricsJob.name);

  constructor(private readonly ordens: OrdensService) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.handle();
  }

  @Interval(15_000)
  async handle(): Promise<void> {
    try {
      await this.ordens.atualizarMetricas();
    } catch (error) {
      this.logger.warn(
        `Falha ao atualizar métricas de OS: ${(error as Error)?.message ?? error}`,
      );
    }
  }
}
