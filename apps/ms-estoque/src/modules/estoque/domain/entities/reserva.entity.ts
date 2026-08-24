import { randomUUID } from 'crypto';
import { DomainException } from '../exceptions/estoque.exception';
import { IDomainEvent } from '../events/domain-event.interface';

export class Reserva {
  private constructor(
    public readonly id: string,
    public readonly dispositivoId: string,
    public readonly ordemServicoId: string,
    public readonly dataReserva: Date,
    public readonly expiraEm: Date,
    private _domainEvents: IDomainEvent[] = [],
  ) { }

  static criar(dispositivoId: string, ordemServicoId: string, expiraEm: Date): Reserva {
    // Tolerância de 1 segundo: expiraEm > now() - 1000
    const now = new Date();
    if (expiraEm.getTime() <= now.getTime() - 1000) {
      throw new DomainException('A data de expiração deve ser futura');
    }
    const id = randomUUID();
    const dataReserva = now;
    const reserva = new Reserva(id, dispositivoId, ordemServicoId, dataReserva, expiraEm);
    reserva.addDomainEvent(new ReservaCriada(id, dispositivoId, ordemServicoId, expiraEm));
    return reserva;
  }

  isExpirada(): boolean {
    return new Date() > this.expiraEm;
  }

  cancelar(): void {
    this.addDomainEvent(new ReservaCancelada(this.id, this.dispositivoId, this.ordemServicoId));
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

// Eventos (serão definidos em 2.1.7, mas colocado aqui)
export class ReservaCriada implements IDomainEvent {
  public readonly eventName = 'ReservaCriada';
  public readonly occurredAt = new Date();
  constructor(
    public readonly aggregateId: string,
    public readonly dispositivoId: string,
    public readonly ordemServicoId: string,
    public readonly expiraEm: Date,
  ) { }
}

export class ReservaCancelada implements IDomainEvent {
  public readonly eventName = 'ReservaCancelada';
  public readonly occurredAt = new Date();
  constructor(
    public readonly aggregateId: string,
    public readonly dispositivoId: string,
    public readonly ordemServicoId: string,
  ) { }
}
