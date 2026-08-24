import { Injectable } from '@nestjs/common';
import { MetricService } from '@trackland/shared/observability/metric.service';
import { LiberarReservasPorOrdemServico } from '../../domain/services/liberar-reservas.service';
import { EstoqueDisponivelNovamentePublisher } from '../../infrastructure/messaging/estoque-disponivel.publisher';

/**
 * Idempotência agora pertence ao CONSUMER (claim 'os.cancelada', Spec 5 §5.9);
 * a chave paralela 'cancelamento' foi removida.
 */
@Injectable()
export class LiberarReservasPorCancelamentoUseCase {
  constructor(
    private readonly liberarService: LiberarReservasPorOrdemServico,
    private readonly disponivelPublisher: EstoqueDisponivelNovamentePublisher,
    private readonly metricService: MetricService,
  ) { }

  async execute(ordemServicoId: string): Promise<void> {
    const dispositivosLiberados = await this.liberarService.liberar(ordemServicoId);

    this.metricService
      .getCounter('ms_estoque_reservas_liberadas_total')
      .inc(dispositivosLiberados.length);

    if (dispositivosLiberados.length > 0) {
      const numerosSerie = dispositivosLiberados.map((d) => d.numeroSerie.getValue());
      await this.disponivelPublisher.publish(ordemServicoId, numerosSerie);
    }
  }
}
