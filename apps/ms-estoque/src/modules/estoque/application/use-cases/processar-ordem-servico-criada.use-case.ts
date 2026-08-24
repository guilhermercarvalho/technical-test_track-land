import { Inject, Injectable } from '@nestjs/common';
import { MetricService } from '@trackland/shared/observability/metric.service';
import { TracingService } from '@trackland/shared/observability/tracing.service';
import type { IDispositivoRepository } from '@domain/repositories/dispositivo.repository.interface';
import { EstoqueInsuficienteException } from '../../domain/exceptions/estoque.exception';
import { PerfilToDispositivosService } from '../../domain/services/perfil-to-dispositivos.service';
import { EstoquePublisher } from '../../infrastructure/messaging/estoque.publisher';

const EXPIRACAO_RESERVA_MINUTOS = 30;

/**
 * Spec 5 §5.1/§5.4: fluxo os.criada.
 * - Idempotência pertence ao CONSUMER (claim 'os.criada'); a chave paralela
 *   'PROCESSAR_OS' foi removida;
 * - Reserva é transacional (FOR UPDATE SKIP LOCKED) — sem verificação fora da
 *   transação (M4);
 * - PerfilNaoMapeadoException propaga para o consumer responder C3.
 */
@Injectable()
export class ProcessarOrdemServicoCriadaUseCase {
  constructor(
    @Inject('IDispositivoRepository')
    private readonly dispositivoRepository: IDispositivoRepository,
    private readonly perfilToDispositivosService: PerfilToDispositivosService,
    private readonly estoquePublisher: EstoquePublisher,
    private readonly metricService: MetricService,
    private readonly tracingService: TracingService,
  ) {}

  async execute(ordemServicoId: string, perfilMonitoramentoId: string): Promise<void> {
    const span = this.tracingService.getActiveSpan();

    // 1. Resolver tipos exigidos pelo perfil (C3 se não mapeado)
    const tipos = await this.perfilToDispositivosService.buscarTipos(perfilMonitoramentoId);

    // 2. Reservar atomicamente um dispositivo de cada tipo
    const expiracaoEm = new Date(Date.now() + EXPIRACAO_RESERVA_MINUTOS * 60_000);
    try {
      const reservados = await this.dispositivoRepository.reservarPorTipos(
        tipos,
        ordemServicoId,
        expiracaoEm,
      );

      // 3. Notificar ms-ordem-servico
      await this.estoquePublisher.publishReservado(
        ordemServicoId,
        reservados.map((d) => ({ numeroSerie: d.numeroSerie.getValue(), tipo: d.tipo })),
      );

      this.metricService
        .getCounter('ms_estoque_dispositivos_reservados_total')
        .inc(reservados.length);

      if (span) {
        span.setAttribute('estoque.reservados', reservados.length);
      }
    } catch (error) {
      if (error instanceof EstoqueInsuficienteException) {
        const faltantes = error.faltantes;
        if (span) {
          span.setAttribute('estoque.faltantes', faltantes);
        }
        await this.estoquePublisher.publishIndisponivel(
          ordemServicoId,
          faltantes,
          'ESTOQUE_INSUFICIENTE',
        );
        return;
      }
      throw error;
    }
  }
}
