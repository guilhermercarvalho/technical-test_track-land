import { OrdemServicoNaoEncontradaException, StatusInvalidoException } from '@domain/exceptions/ordem-servico.exception';
import type { IOrdemServicoRepository } from '@domain/repositories/ordem-servico.repository.interface';
import { IdempotencyService } from '@trackland/shared/messaging/idempotency/idempotency.service';
import { RK } from '@trackland/shared/messaging';
import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { MetricService } from '@trackland/shared/observability/metric.service';
import { TracingService } from '@trackland/shared/observability/tracing.service';
import { DecisaoPendencia, ResponderPendenciaDto } from '../dto/responder-pendencia.dto';

@Injectable()
export class ResponderPendenciaEstoqueUseCase {
  constructor(
    @Inject('IOrdemServicoRepository')
    private readonly ordemServicoRepo: IOrdemServicoRepository,
    private readonly idempotencyService: IdempotencyService,
    private readonly tracingService: TracingService,
    private readonly metricService: MetricService,
  ) { }

  // CORREÇÃO: parâmetro renomeado para clientId
  async execute(ordemServicoId: string, dto: ResponderPendenciaDto, clientId: string): Promise<void> {
    const os = await this.ordemServicoRepo.findById(ordemServicoId);
    if (!os) throw new OrdemServicoNaoEncontradaException(ordemServicoId);
    if (os.clienteId !== clientId) throw new ForbiddenException('Esta Ordem de Serviço pertence a outro cliente');
    // Spec 6 §6.2 (E2): CANCELAR é permitido em CRIADA, ALOCADA e PENDENTE_ESTOQUE —
    // publicar os.cancelada para o estoque liberar reservas. AGUARDAR exige pendência.
    const statusCancelavel = ['CRIADA', 'ALOCADA', 'PENDENTE_ESTOQUE'];
    if (dto.decisao === DecisaoPendencia.CANCELAR && !statusCancelavel.includes(os.status)) {
      throw new StatusInvalidoException(os.status, 'cancelamento');
    }
    if (dto.decisao === DecisaoPendencia.AGUARDAR && os.status !== 'PENDENTE_ESTOQUE') {
      throw new StatusInvalidoException(os.status, 'decisão de pendência');
    }

    const span = this.tracingService.getActiveSpan();
    const statusAntes = os.status;
    if (span) {
      span.setAttribute('ordem_servico.id', os.id);
      span.setAttribute('ordem_servico.status_antes', os.status);
      span.setAttribute('decisao', dto.decisao);
      span.setAttribute('cliente.id', clientId);
      span.setAttribute('tipo_operacao', 'responder_pendencia_estoque');
    }

    const jaProcessado = await this.idempotencyService.isDuplicate('DECISAO_CLIENTE', ordemServicoId);
    if (jaProcessado) {
      if (span) {
        span.setAttribute('idempotent_skip', true);
        span.setAttribute('idempotent_key', `DECISAO_CLIENTE:${ordemServicoId}`);
      }
      return;
    }

    if (dto.decisao === DecisaoPendencia.CANCELAR) {
      os.cancelar();
      const eventoCancelamento = os.domainEvents[0];
      // ⭐ C1: routingKey EXPLÍCITA — sem ela o outbox recusa (fail-fast)
      await this.ordemServicoRepo.save(os, eventoCancelamento, RK.OS_CANCELADA);

      const counter = this.metricService.getCounter('ms_ordem_servico_ordem_servico_cancelada_total', {
        description: 'Total de ordens de serviço canceladas',
        labelNames: ['perfil_id', 'status'],
      });
      counter.inc({ perfil_id: os.perfilMonitoramentoId, status: 'CANCELADA' }, 1);

      if (statusAntes === 'PENDENTE_ESTOQUE') {
        const gauge = this.metricService.getGauge('ms_ordem_servico_ordem_servico_pendente_estoque_ativa', {
          description: 'Número atual de OS no estado PENDENTE_ESTOQUE',
          labelNames: ['perfil_id'],
        });
        gauge.dec({ perfil_id: os.perfilMonitoramentoId }, 1);
      }
    } else {
      await this.ordemServicoRepo.save(os);
    }

    if (span) {
      span.setAttribute('ordem_servico.status_depois', os.status);
    }

    await this.idempotencyService.markAsProcessed('DECISAO_CLIENTE', ordemServicoId);
  }
}
