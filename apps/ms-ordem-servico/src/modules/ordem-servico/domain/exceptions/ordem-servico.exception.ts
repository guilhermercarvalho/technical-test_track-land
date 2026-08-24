export class OrdemServicoException extends Error {
  constructor(message: string, public readonly code: string) {
    super(message);
    this.name = 'OrdemServicoException';
  }
}

export class StatusInvalidoException extends OrdemServicoException {
  constructor(statusAtual: string, statusNovo: string) {
    super(
      `Não é possível alterar o status de "${statusAtual}" para "${statusNovo}"`,
      'INVALID_STATUS_TRANSITION'
    );
    this.name = 'StatusInvalidoException';
  }
}

export class OrdemServicoNaoEncontradaException extends OrdemServicoException {
  constructor(id: string) {
    super(`Ordem de Serviço com id ${id} não encontrada`, 'ORDEM_SERVICO_NAO_ENCONTRADA');
    this.name = 'OrdemServicoNaoEncontradaException';
  }
}
