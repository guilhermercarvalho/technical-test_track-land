export class OrdemServicoException extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OrdemServicoException';
  }
}

export class StatusInvalidoException extends OrdemServicoException {
  constructor(statusAtual: string, statusNovo: string) {
    super(`Não é possível alterar o status de "${statusAtual}" para "${statusNovo}"`);
    this.name = 'StatusInvalidoException';
  }
}

export class OrdemServicoNaoEncontradaException extends OrdemServicoException {
  constructor(id: string) {
    super(`Ordem de Serviço com id ${id} não encontrada`);
  }
}
