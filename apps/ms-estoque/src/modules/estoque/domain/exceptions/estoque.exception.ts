export class DomainException extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DomainException';
  }
}

export class EstoqueException extends DomainException {
  constructor(message: string) {
    super(message);
    this.name = 'EstoqueException';
  }
}

export class DispositivoNaoEncontradoException extends EstoqueException {
  constructor(id: string) {
    super(`Dispositivo com id ${id} não encontrado`);
    this.name = 'DispositivoNaoEncontradoException';
  }
}

export class DispositivoIndisponivelException extends EstoqueException {
  constructor(ids: string[]) {
    super(`Dispositivos indisponíveis: ${ids.join(', ')}`);
    this.name = 'DispositivoIndisponivelException';
  }
}

export class ReservaExpiradaException extends EstoqueException {
  constructor(reservaId: string) {
    super(`Reserva ${reservaId} expirada`);
    this.name = 'ReservaExpiradaException';
  }
}

export class InvalidStateTransitionException extends EstoqueException {
  constructor(statusAtual: string, statusNovo: string) {
    super(`Não é possível transitar de ${statusAtual} para ${statusNovo}`);
    this.name = 'InvalidStateTransitionException';
  }
}

/** C3: perfil sem dispositivos mapeados é resposta de negócio, não erro técnico */
export class PerfilNaoMapeadoException extends DomainException {
  constructor(perfilMonitoramentoId: string) {
    super(`Perfil de monitoramento ${perfilMonitoramentoId} não possui dispositivos mapeados`);
    this.name = 'PerfilNaoMapeadoException';
  }
}

/** Spec 5 §5.4: estoque insuficiente para os tipos exigidos (reserva transacional) */
export class EstoqueInsuficienteException extends DomainException {
  constructor(public readonly faltantes: string[]) {
    super(`Estoque insuficiente para os tipos: ${faltantes.join(', ')}`);
    this.name = 'EstoqueInsuficienteException';
  }
}

/** Spec 5 §5.8: número de série duplicado no cadastro de dispositivo */
export class NumeroSerieDuplicadoException extends DomainException {
  constructor(numeroSerie: string) {
    super(`Número de série já cadastrado: ${numeroSerie}`);
    this.name = 'NumeroSerieDuplicadoException';
  }
}
