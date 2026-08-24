import { IDomainEvent } from '@domain/events/domain-event.interface';
import { randomUUID } from 'crypto';
import { InvalidStateTransitionException } from '../exceptions/estoque.exception';
import { Especificacoes } from '../value-objects/especificacoes.vo';
import { NumeroSerie } from '../value-objects/numero-serie.vo';
import { StatusDispositivo } from '../value-objects/status-dispositivo.enum';
import { TipoDispositivo } from '../value-objects/tipo-dispositivo.enum';

export class Dispositivo {
  private constructor(
    public readonly id: string,
    public readonly tipo: TipoDispositivo,
    public readonly numeroSerie: NumeroSerie,
    public status: StatusDispositivo,
    public readonly especificacoes?: Especificacoes,
    public readonly createdAt: Date = new Date(),
    public updatedAt: Date = new Date(),
    private _domainEvents: IDomainEvent[] = [],
  ) { }

  // Factory method para criação (gera eventos)
  static criar(
    tipo: TipoDispositivo,
    numeroSerie: NumeroSerie,
    especificacoes?: Especificacoes,
  ): Dispositivo {
    const id = randomUUID();
    const dispositivo = new Dispositivo(
      id,
      tipo,
      numeroSerie,
      StatusDispositivo.DISPONIVEL,
      especificacoes,
    );
    dispositivo.addDomainEvent(new DispositivoCriado(id, tipo, numeroSerie.getValue()));
    return dispositivo;
  }

  // Método para restaurar a partir de dados persistidos (não gera eventos)
  static restaurar(
    id: string,
    tipo: TipoDispositivo,
    numeroSerie: NumeroSerie,
    status: StatusDispositivo,
    especificacoes?: Especificacoes,
    createdAt?: Date,
    updatedAt?: Date,
  ): Dispositivo {
    return new Dispositivo(
      id,
      tipo,
      numeroSerie,
      status,
      especificacoes,
      createdAt ?? new Date(),
      updatedAt ?? new Date(),
      [],
    );
  }

  reservar(ordemServicoId: string): void {
    if (this.status !== StatusDispositivo.DISPONIVEL) {
      throw new InvalidStateTransitionException(this.status, StatusDispositivo.RESERVADO);
    }
    this.status = StatusDispositivo.RESERVADO;
    this.updatedAt = new Date();
    this.addDomainEvent(new DispositivoReservado(this.id, ordemServicoId));
  }

  instalar(): void {
    if (this.status !== StatusDispositivo.RESERVADO) {
      throw new InvalidStateTransitionException(this.status, StatusDispositivo.INSTALADO);
    }
    this.status = StatusDispositivo.INSTALADO;
    this.updatedAt = new Date();
    this.addDomainEvent(new DispositivoInstalado(this.id));
  }

  liberar(): void {
    if (this.status !== StatusDispositivo.RESERVADO && this.status !== StatusDispositivo.INSTALADO) {
      throw new InvalidStateTransitionException(this.status, StatusDispositivo.DISPONIVEL);
    }
    this.status = StatusDispositivo.DISPONIVEL;
    this.updatedAt = new Date();
    this.addDomainEvent(new DispositivoLiberado(this.id));
  }

  inativar(): void {
    if (this.status === StatusDispositivo.RESERVADO) {
      throw new InvalidStateTransitionException(this.status, StatusDispositivo.INATIVO);
    }
    this.status = StatusDispositivo.INATIVO;
    this.updatedAt = new Date();
    this.addDomainEvent(new DispositivoInativado(this.id));
  }

  private addDomainEvent(event: IDomainEvent): void {
    this._domainEvents.push(event);
  }

  get domainEvents(): ReadonlyArray<IDomainEvent> {
    return this._domainEvents;
  }

  clearDomainEvents(): void {
    this._domainEvents = [];
  }
}

// Eventos de domínio
export class DispositivoCriado implements IDomainEvent {
  public readonly eventName = 'DispositivoCriado';
  public readonly occurredAt = new Date();
  constructor(
    public readonly aggregateId: string,
    public readonly tipo: TipoDispositivo,
    public readonly numeroSerie: string,
  ) { }
}

export class DispositivoReservado implements IDomainEvent {
  public readonly eventName = 'DispositivoReservado';
  public readonly occurredAt = new Date();
  constructor(
    public readonly aggregateId: string,
    public readonly ordemServicoId: string,
  ) { }
}

export class DispositivoInstalado implements IDomainEvent {
  public readonly eventName = 'DispositivoInstalado';
  public readonly occurredAt = new Date();
  constructor(public readonly aggregateId: string) { }
}

export class DispositivoLiberado implements IDomainEvent {
  public readonly eventName = 'DispositivoLiberado';
  public readonly occurredAt = new Date();
  constructor(public readonly aggregateId: string) { }
}

export class DispositivoInativado implements IDomainEvent {
  public readonly eventName = 'DispositivoInativado';
  public readonly occurredAt = new Date();
  constructor(public readonly aggregateId: string) { }
}
