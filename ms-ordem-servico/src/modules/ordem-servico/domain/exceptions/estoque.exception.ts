export class EstoqueIndisponivelException extends Error {
  constructor(missingSensors: string[]) {
    super(`Estoque indisponível para os sensores: ${missingSensors.join(', ')}`);
    this.name = 'EstoqueIndisponivelException';
  }
}
