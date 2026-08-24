import { OrdemServicoNaoEncontradaException } from '@domain/exceptions/ordem-servico.exception';
import type { IOrdemServicoRepository } from '@domain/repositories/ordem-servico.repository.interface';
import { IdempotencyService } from '@trackland/shared/messaging/idempotency/idempotency.service';
import { Inject, Injectable } from '@nestjs/common';
import { MetricService } from '@trackland/shared/observability/metric.service';
import { TracingService } from '@trackland/shared/observability/tracing.service';
import { MarcarPendenteEstoqueDto } from '../dto/marcar-pendente-estoque.dto';

@Injectable()
export class MarcarPendenteEstoqueUseCase {
  constructor(
    @Inject('IOrdemServicoRepository')
    private readonly ordemServicoRepo: IOrdemServicoRepository,
    private readonly idempotencyService: IdempotencyService,
    private readonly metricService: MetricService,
    private readonly tracingService: TracingService,
  ) { }

  async execute(dto: MarcarPendenteEstoqueDto): Promise<void> {
    const span = this.tracingService.getActiveSpan();
    if (span) {
      span.setAttribute('tipo_operacao', 'marcar_pendente_estoque');
    }

    const jaProcessado = await this.idempotencyService.isDuplicate('PENDENTE_ESTOQUE', dto.ordemServicoId);
    if (jaProcessado) {
      if (span) {
        span.setAttribute('idempotent_skip', true);
        span.setAttribute('idempotent_key', `PENDENTE_ESTOQUE:${dto.ordemServicoId}`);
      }
      return;
    }

    const os = await this.ordemServicoRepo.findById(dto.ordemServicoId);
    if (!os) {
      throw new OrdemServicoNaoEncontradaException(dto.ordemServicoId);
    }

    if (span) {
      span.setAttribute('ordem_servico.id', os.id);
      span.setAttribute('ordem_servico.status_antes', os.status);
    }

    os.marcarPendenteEstoque();
    await this.ordemServicoRepo.save(os);

    // Métricas
    const counter = this.metricService.getCounter('ms_ordem_servico_ordem_servico_pendente_total', {
      description: 'Total de ordens de serviço que entraram em pendência de estoque',
      labelNames: ['perfil_id', 'status'],
    });
    counter.inc({ perfil_id: os.perfilMonitoramentoId, status: 'PENDENTE_ESTOQUE' }, 1);

    const gauge = this.metricService.getGauge('ms_ordem_servico_ordem_servico_pendente_estoque_ativa', {
      description: 'Número atual de OS no estado PENDENTE_ESTOQUE',
      labelNames: ['perfil_id'],
    });
    gauge.inc({ perfil_id: os.perfilMonitoramentoId }, 1);

    if (span) {
      span.setAttribute('ordem_servico.status_depois', os.status);
    }

    await this.idempotencyService.markAsProcessed('PENDENTE_ESTOQUE', dto.ordemServicoId);
  }
}
