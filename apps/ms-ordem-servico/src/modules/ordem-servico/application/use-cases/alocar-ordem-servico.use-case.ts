import { OrdemServicoNaoEncontradaException } from '@domain/exceptions/ordem-servico.exception';
import type { IOrdemServicoRepository } from '@domain/repositories/ordem-servico.repository.interface';
import { IdempotencyService } from '@trackland/shared/messaging/idempotency/idempotency.service';
import { Inject, Injectable } from '@nestjs/common';
import { MetricService } from '@trackland/shared/observability/metric.service';
import { TracingService } from '@trackland/shared/observability/tracing.service';
import { AlocarOrdemServicoDto } from '../dto/alocar-ordem-servico.dto';

@Injectable()
export class AlocarOrdemServicoUseCase {
  constructor(
    @Inject('IOrdemServicoRepository')
    private readonly ordemServicoRepo: IOrdemServicoRepository,
    private readonly idempotencyService: IdempotencyService,
    private readonly tracingService: TracingService,
    private readonly metricService: MetricService,
  ) { }

  async execute(dto: AlocarOrdemServicoDto): Promise<void> {
    const os = await this.ordemServicoRepo.findById(dto.ordemServicoId);
    if (!os) throw new OrdemServicoNaoEncontradaException(dto.ordemServicoId);
    // Corrida cancelamento x reserva tardia: OS cancelada não pode ser
    // realocada — ack sem erro (evita loop nack→DLQ por mensagem venenosa).
    if (os.status === 'CANCELADA') return;

    const span = this.tracingService.getActiveSpan();
    if (span) {
      span.setAttribute('ordem_servico.id', os.id);
      span.setAttribute('ordem_servico.status_antes', os.status);
      span.setAttribute('cliente.id', os.clienteId);
      span.setAttribute('tipo_operacao', 'alocar_os');
    }

    // Idempotência – se já processado, marcar no span e sair
    const jaProcessado = await this.idempotencyService.isDuplicate('ALOCAR_ORDEM', dto.ordemServicoId);
    if (jaProcessado) {
      if (span) {
        span.setAttribute('idempotent_skip', true);
        span.setAttribute('idempotent_key', `ALOCAR_ORDEM:${dto.ordemServicoId}`);
      }
      return;
    }

    const statusAnterior = os.status;
    const startTime = os.dataCriacao.getTime();
    os.alocar();
    await this.ordemServicoRepo.save(os);

    // Métricas
    const counter = this.metricService.getCounter('ms_ordem_servico_ordem_servico_alocada_total', {
      description: 'Total de ordens de serviço alocadas',
      labelNames: ['perfil_id', 'status'],
    });
    counter.inc({ perfil_id: os.perfilMonitoramentoId, status: 'ALOCADA' }, 1);

    const duracaoSegundos = (Date.now() - startTime) / 1000;
    const histogram = this.metricService.getHistogram('ms_ordem_servico_ordem_servico_tempo_ate_alocacao_seconds', {
      description: 'Tempo entre criação e alocação (segundos)',
      buckets: [0.1, 0.5, 1, 2, 5, 10, 30, 60],
      labelNames: ['perfil_id'],
    });
    histogram.observe({ perfil_id: os.perfilMonitoramentoId }, duracaoSegundos);

    if (statusAnterior === 'PENDENTE_ESTOQUE') {
      const gauge = this.metricService.getGauge('ms_ordem_servico_ordem_servico_pendente_estoque_ativa', {
        description: 'Número atual de OS no estado PENDENTE_ESTOQUE',
        labelNames: ['perfil_id'],
      });
      gauge.dec({ perfil_id: os.perfilMonitoramentoId }, 1);
    }

    if (span) {
      span.setAttribute('ordem_servico.status_depois', os.status);
    }

    await this.idempotencyService.markAsProcessed('ALOCAR_ORDEM', dto.ordemServicoId);
  }
}
