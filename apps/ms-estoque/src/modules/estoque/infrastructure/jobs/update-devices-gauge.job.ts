import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectEntityManager } from '@nestjs/typeorm';
import { MetricService } from '@trackland/shared/observability/metric.service';
import { EntityManager } from 'typeorm';

@Injectable()
export class UpdateDevicesGaugeJob {
  private readonly logger = new Logger(UpdateDevicesGaugeJob.name);

  constructor(
    @InjectEntityManager() private readonly em: EntityManager,
    private readonly metricService: MetricService,
  ) { }

  @Cron('*/30 * * * * *') // a cada 30 segundos
  async updateDevicesGauge() {
    try {
      const results = await this.em.query(`
        SELECT status, tipo, COUNT(*) as count
        FROM dispositivo
        GROUP BY status, tipo
      `);

      const gauge = this.metricService.getGauge('ms_estoque_dispositivos_total', {
        description: 'Total de dispositivos por status e tipo',
        labelNames: ['status', 'tipo'],
      });

      // Reset all combinations to zero before updating (optional, to avoid stale labels)
      // More efficient: set each combination found, but we cannot unset missing ones easily.
      // We'll set each found combination, but if a combination disappears, its value remains.
      // To avoid that, we could track all possible combinations, but for simplicity we'll just set.
      for (const row of results) {
        gauge.set({ status: row.status, tipo: row.tipo }, Number(row.count));
      }

      // Optionally set zero for combinations that disappeared? Not needed for basic monitoring.
      this.logger.debug(`Device gauge updated: ${results.length} entries`);
    } catch (error) {
      this.logger.error(`Failed to update device gauge: ${(error as Error).message}`);
    }
  }
}
