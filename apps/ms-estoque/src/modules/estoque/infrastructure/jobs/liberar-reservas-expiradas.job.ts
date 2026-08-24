import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectEntityManager } from '@nestjs/typeorm';
import { IdempotencyService } from '@trackland/shared/messaging/idempotency/idempotency.service';
import { MetricService } from '@trackland/shared/observability/metric.service';
import { EntityManager, LessThan } from 'typeorm';
import { StatusDispositivo } from '../../domain/value-objects/status-dispositivo.enum';
import { EstoqueDisponivelNovamentePublisher } from '../messaging/estoque-disponivel.publisher';
import { ReservaEntity } from '../persistence/reserva.entity';

@Injectable()
export class LiberarReservasExpiradasJob {
  private readonly logger = new Logger(LiberarReservasExpiradasJob.name);

  constructor(
    @InjectEntityManager()
    private readonly entityManager: EntityManager,
    private readonly disponivelPublisher: EstoqueDisponivelNovamentePublisher,
    private readonly idempotencyService: IdempotencyService,
    private readonly metricService: MetricService,
  ) { }

  /**
   * Spec 5 §5.5: por OS — claim atômico ('expiracao', osId) + transação única
   * que libera todos os dispositivos daquela OS + publicação DEPOIS do commit
   * (M7). Reserva já liberada → ack silencioso (skip).
   */
  @Cron('*/5 * * * *') // a cada 5 minutos
  async liberarReservasExpiradas() {
    this.logger.debug('Executando job de expiração de reservas');

    const reservasExpiradas = await this.entityManager.find(ReservaEntity, {
      where: { expiraEm: LessThan(new Date()) },
      relations: ['dispositivo'],
    });

    if (reservasExpiradas.length === 0) {
      return;
    }

    // Agrupar por OS — uma transação e um evento por ordemServicoId
    const porOs = new Map<string, ReservaEntity[]>();
    for (const reserva of reservasExpiradas) {
      const lista = porOs.get(reserva.ordemServicoId) ?? [];
      lista.push(reserva);
      porOs.set(reserva.ordemServicoId, lista);
    }

    this.logger.log(`Expiração detectada em ${porOs.size} OS(s)`);

    for (const [ordemServicoId, reservas] of porOs.entries()) {
      const claimed = await this.idempotencyService.claim('expiracao', ordemServicoId);
      if (!claimed) {
        this.logger.warn(`Expiração duplicada ignorada para OS ${ordemServicoId}`);
        continue;
      }

      try {
        const liberados = await this.liberarTransacional(ordemServicoId, reservas);
        if (liberados.length === 0) {
          this.logger.log(`Nada a liberar para OS ${ordemServicoId} (já liberado)`);
          continue;
        }

        this.metricService
          .getCounter('ms_estoque_reservas_expiradas_total')
          .inc(liberados.length);

        // M7: publica APÓS o commit da transação
        await this.disponivelPublisher.publish(ordemServicoId, liberados);
        this.logger.log(
          `Evento estoque.disponivel publicado para OS ${ordemServicoId} (${liberados.length} dispositivo(s))`,
        );
      } catch (error) {
        this.logger.error(
          `Erro ao processar expiração da OS ${ordemServicoId}: ${(error as Error).message}`,
        );
      }
    }

    this.logger.log('Job de expiração de reservas concluído');
  }

  /** Transação única: libera dispositivos + remove todas as reservas da OS */
  private async liberarTransacional(
    ordemServicoId: string,
    reservas: ReservaEntity[],
  ): Promise<string[]> {
    return this.entityManager.transaction(async (manager) => {
      const numerosSerie: string[] = [];

      for (const reserva of reservas) {
        const dispositivo = reserva.dispositivo;
        if (!dispositivo) continue;

        dispositivo.status = StatusDispositivo.DISPONIVEL;
        dispositivo.updatedAt = new Date();
        await manager.save(dispositivo);

        numerosSerie.push(dispositivo.numeroSerie);
      }

      await manager.delete(ReservaEntity, { ordemServicoId });

      return numerosSerie;
    });
  }
}
