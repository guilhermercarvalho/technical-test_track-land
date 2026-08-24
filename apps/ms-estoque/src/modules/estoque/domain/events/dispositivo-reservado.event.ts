import { IDomainEvent } from './domain-event.interface';

export class DispositivoReservado implements IDomainEvent {
  public readonly eventName = 'DispositivoReservado';
  public readonly occurredAt = new Date();
  constructor(
    public readonly aggregateId: string,
    public readonly ordemServicoId: string,
  ) { }
}
