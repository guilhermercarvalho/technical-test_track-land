import { IDomainEvent } from './domain-event.interface';

export class DispositivoLiberado implements IDomainEvent {
  public readonly eventName = 'DispositivoLiberado';
  public readonly occurredAt = new Date();
  constructor(public readonly aggregateId: string) { }
}
