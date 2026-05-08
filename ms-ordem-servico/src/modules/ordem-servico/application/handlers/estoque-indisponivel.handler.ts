import { MarcarPendenteEstoqueDto } from '@application/dto/marcar-pendente-estoque.dto';
import { Injectable } from '@nestjs/common';
import { EstoqueIndisponivelEventDto } from '../ports/estoque-event-dtos';
import { IEventHandler } from '../ports/event-handler.port';
import { MarcarPendenteEstoqueUseCase } from '../use-cases/marcar-pendente-estoque.use-case';

@Injectable()
export class EstoqueIndisponivelHandler implements IEventHandler<EstoqueIndisponivelEventDto> {
  constructor(private readonly marcarPendenteEstoque: MarcarPendenteEstoqueUseCase) { }

  async handle(event: EstoqueIndisponivelEventDto): Promise<void> {
    const dto: MarcarPendenteEstoqueDto = {
      ordemServicoId: event.ordemServicoId,
      dispositivosFaltantes: event.dispositivosFaltantes,
    };
    await this.marcarPendenteEstoque.execute(dto);
  }
}
