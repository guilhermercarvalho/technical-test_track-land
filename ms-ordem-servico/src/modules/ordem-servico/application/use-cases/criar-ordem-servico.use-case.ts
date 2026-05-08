import { OrdemServico } from '@domain/entities/ordem-servico.entity';
import type { IOrdemServicoRepository } from '@domain/repositories/ordem-servico.repository.interface';
import { Inject, Injectable } from '@nestjs/common';
import { ResourceNotFoundException } from '@domain/exceptions/resource-not-found.exception';
import { CriarOrdemServicoDto } from '../dto/criar-ordem-servico.dto';
import type { IClienteService } from '../ports/cliente-service.port';
import type { IPerfilMonitoramentoService } from '../ports/perfil-monitoramento-service.port';
import type { IVeiculoService } from '../ports/veiculo-service.port';

@Injectable()
export class CriarOrdemServicoUseCase {
  constructor(
    @Inject('IOrdemServicoRepository')
    private readonly ordemServicoRepo: IOrdemServicoRepository,
    @Inject('IClienteService')
    private readonly clienteService: IClienteService,
    @Inject('IVeiculoService')
    private readonly veiculoService: IVeiculoService,
    @Inject('IPerfilMonitoramentoService')
    private readonly perfilService: IPerfilMonitoramentoService,
  ) { }

  async execute(clienteId: string, dto: CriarOrdemServicoDto): Promise<OrdemServico> {
    // Valida se os recursos referenciados existem
    const clienteExiste = await this.clienteService.exists(clienteId);
    if (!clienteExiste) {
      throw new ResourceNotFoundException('Cliente', clienteId);
    }

    const veiculoExiste = await this.veiculoService.exists(dto.veiculoId);
    if (!veiculoExiste) {
      throw new ResourceNotFoundException('Veículo', dto.veiculoId);
    }

    const perfilExiste = await this.perfilService.exists(dto.perfilMonitoramentoId);
    if (!perfilExiste) {
      throw new ResourceNotFoundException('Perfil de monitoramento', dto.perfilMonitoramentoId);
    }

    // Cria e persiste a OS (o evento já é registrado internamente)
    const os = OrdemServico.criar(
      clienteId,
      dto.veiculoId,
      dto.perfilMonitoramentoId,
    );
    return this.ordemServicoRepo.save(os, os.domainEvents[0]);
  }
}
