import { OrdemServicoNaoEncontradaException } from '@domain/exceptions/ordem-servico.exception';
import type { IOrdemServicoRepository } from '@domain/repositories/ordem-servico.repository.interface';
import { Inject, Injectable } from '@nestjs/common';

@Injectable()
export class AlocarOrdemServicoUseCase {
  constructor(
    @Inject('IOrdemServicoRepository')
    private readonly ordemServicoRepo: IOrdemServicoRepository,
  ) { }

  async execute(ordemServicoId: string): Promise<void> {
    const os = await this.ordemServicoRepo.findById(ordemServicoId);
    if (!os) {
      throw new OrdemServicoNaoEncontradaException(ordemServicoId);
    }
    os.alocar();
    await this.ordemServicoRepo.save(os);
  }
}
