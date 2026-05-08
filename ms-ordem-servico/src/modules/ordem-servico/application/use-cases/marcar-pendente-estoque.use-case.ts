import { OrdemServicoNaoEncontradaException } from '@domain/exceptions/ordem-servico.exception';
import type { IOrdemServicoRepository } from '@domain/repositories/ordem-servico.repository.interface';
import { IdempotencyService } from '@domain/services/idempotency.service';
import { Inject, Injectable } from '@nestjs/common';
import { MarcarPendenteEstoqueDto } from '../dto/marcar-pendente-estoque.dto';

@Injectable()
export class MarcarPendenteEstoqueUseCase {
  constructor(
    @Inject('IOrdemServicoRepository')
    private readonly ordemServicoRepo: IOrdemServicoRepository,
    private readonly idempotencyService: IdempotencyService,
  ) { }

  async execute(dto: MarcarPendenteEstoqueDto): Promise<void> {
    const jaProcessado = await this.idempotencyService.isDuplicate('PENDENTE_ESTOQUE', dto.ordemServicoId);
    if (jaProcessado) {
      return;
    }

    const os = await this.ordemServicoRepo.findById(dto.ordemServicoId);
    if (!os) {
      throw new OrdemServicoNaoEncontradaException(dto.ordemServicoId);
    }
    os.marcarPendenteEstoque();
    await this.ordemServicoRepo.save(os);
    await this.idempotencyService.markAsProcessed('PENDENTE_ESTOQUE', dto.ordemServicoId);
  }
}
