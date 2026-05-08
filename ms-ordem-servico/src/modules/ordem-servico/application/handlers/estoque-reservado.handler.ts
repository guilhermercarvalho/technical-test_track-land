import { Injectable } from '@nestjs/common';
import { EstoqueReservadoEventDto } from '../ports/estoque-event-dtos';
import { IEventHandler } from '../ports/event-handler.port';
import { AlocarOrdemServicoUseCase } from '../use-cases/alocar-ordem-servico.use-case';

@Injectable()
export class EstoqueReservadoHandler implements IEventHandler<EstoqueReservadoEventDto> {
  constructor(private readonly alocarOrdemServico: AlocarOrdemServicoUseCase) { }

  async handle(event: EstoqueReservadoEventDto): Promise<void> {
    await this.alocarOrdemServico.execute(event.ordemServicoId);
  }
}
