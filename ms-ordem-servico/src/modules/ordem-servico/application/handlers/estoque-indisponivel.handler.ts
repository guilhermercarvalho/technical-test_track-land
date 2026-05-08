import { Injectable } from '@nestjs/common';
import { IEventHandler } from '../ports/event-handler.port';
import { EstoqueIndisponivelEventDto } from '../ports/estoque-event-dtos';
import { MarcarPendenteEstoqueUseCase } from '../use-cases/marcar-pendente-estoque.use-case';

@Injectable()
export class EstoqueIndisponivelHandler implements IEventHandler<EstoqueIndisponivelEventDto> {
  constructor(private readonly marcarPendenteEstoque: MarcarPendenteEstoqueUseCase) { }

  async handle(event: EstoqueIndisponivelEventDto): Promise<void> {
    await this.marcarPendenteEstoque.execute(event.ordemServicoId);
  }
}
