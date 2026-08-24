import { OrdemServico } from '@domain/entities/ordem-servico.entity';
import { ResourceNotFoundException } from '@domain/exceptions/resource-not-found.exception';
import type { IOrdemServicoRepository } from '@domain/repositories/ordem-servico.repository.interface';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { MetricService } from '@trackland/shared/observability/metric.service';
import { TracingService } from '@trackland/shared/observability/tracing.service';
import { CriarOrdemServicoDto } from '../dto/criar-ordem-servico.dto';
import type { IClienteService } from '../ports/cliente-service.port';
import type { IPerfilMonitoramentoService } from '../ports/perfil-monitoramento-service.port';
import type { IVeiculoService } from '../ports/veiculo-service.port';
import { RK } from '@trackland/shared/messaging/topology';

@Injectable()
export class CriarOrdemServicoUseCase {
  private readonly logger = new Logger(CriarOrdemServicoUseCase.name);

  constructor(
    @Inject('IOrdemServicoRepository')
    private readonly ordemServicoRepo: IOrdemServicoRepository,
    @Inject('IClienteService')
    private readonly clienteService: IClienteService,
    @Inject('IVeiculoService')
    private readonly veiculoService: IVeiculoService,
    @Inject('IPerfilMonitoramentoService')
    private readonly perfilService: IPerfilMonitoramentoService,
    private readonly tracingService: TracingService,
    private readonly metricService: MetricService,
  ) { }

  // CORREÇÃO: parâmetro renomeado para clientId (padronização)
  async execute(dto: CriarOrdemServicoDto, clientId: string): Promise<OrdemServico> {
    this.logger.log({ msg: 'Iniciando criação de OS', dto });

    const activeSpan = this.tracingService.getActiveSpan();
    if (activeSpan) {
      activeSpan.setAttribute('cliente.id', clientId);
      activeSpan.setAttribute('tipo_operacao', 'criar_os');
    }

    const clienteExiste = await this.clienteService.exists(clientId);
    if (!clienteExiste) {
      throw new ResourceNotFoundException('Cliente', clientId);
    }

    const veiculoExiste = await this.veiculoService.exists(dto.veiculoId);
    if (!veiculoExiste) {
      throw new ResourceNotFoundException('Veículo', dto.veiculoId);
    }

    const perfilExiste = await this.perfilService.exists(dto.perfilMonitoramentoId);
    if (!perfilExiste) {
      throw new ResourceNotFoundException('Perfil de monitoramento', dto.perfilMonitoramentoId);
    }

    const os = OrdemServico.criar(clientId, dto.veiculoId, dto.perfilMonitoramentoId);

    if (activeSpan) {
      activeSpan.setAttribute('ordem_servico.id', os.id);
      activeSpan.setAttribute('ordem_servico.status', os.status);
    }

    const counter = this.metricService.getCounter('ms_ordem_servico_ordem_servico_criada_total', {
      description: 'Total de ordens de serviço criadas',
      labelNames: ['perfil_id', 'status'],
    });
    counter.inc({ perfil_id: dto.perfilMonitoramentoId, status: 'CRIADA' }, 1);

    const saved = await this.ordemServicoRepo.save(os, os.domainEvents[0], RK.OS_CRIADA);
    this.logger.log({ msg: 'Ordem de serviço criada com sucesso', osId: saved.id });
    return saved;
  }
}
