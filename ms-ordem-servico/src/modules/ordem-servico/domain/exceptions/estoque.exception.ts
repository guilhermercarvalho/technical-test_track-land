import { OrdemServicoException } from './ordem-servico.exception';

export class EstoqueIndisponivelException extends OrdemServicoException {
  constructor(missingSensors: string[]) {
    super(
      `Estoque indisponível para os sensores: ${missingSensors.join(', ')}`,
      'ESTOQUE_INDISPONIVEL'
    );
    this.name = 'EstoqueIndisponivelException';
  }
}
