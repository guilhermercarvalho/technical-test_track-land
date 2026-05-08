import { OrdemServicoNaoEncontradaException } from '@domain/exceptions/ordem-servico.exception';
import type { IOrdemServicoRepository } from '@domain/repositories/ordem-servico.repository.interface';
import { IdempotencyService } from '@domain/services/idempotency.service';
import { Inject, Injectable } from '@nestjs/common';
import { AlocarOrdemServicoDto } from '../dto/alocar-ordem-servico.dto';

@Injectable()
export class AlocarOrdemServicoUseCase {
  constructor(
    @Inject('IOrdemServicoRepository')
    private readonly ordemServicoRepo: IOrdemServicoRepository,
    private readonly idempotencyService: IdempotencyService,
  ) { }

  async execute(dto: AlocarOrdemServicoDto): Promise<void> {
    const chave = `ordemServicoId:ALOCAR:${dto.ordemServicoId}`;
    const jaProcessado = await this.idempotencyService.isDuplicate('ALOCAR_ORDEM', dto.ordemServicoId);
    if (jaProcessado) {
      return;
    }

    const os = await this.ordemServicoRepo.findById(dto.ordemServicoId);
    if (!os) {
      throw new OrdemServicoNaoEncontradaException(dto.ordemServicoId);
    }
    os.alocar();
    await this.ordemServicoRepo.save(os);
    await this.idempotencyService.markAsProcessed('ALOCAR_ORDEM', dto.ordemServicoId);
  }
}
