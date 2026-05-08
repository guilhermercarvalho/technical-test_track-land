import { DomainEvent } from './domain-event.interface';

export class OrdemServicoAlocada implements DomainEvent {
  readonly eventName = 'OrdemServicoAlocada';
  readonly occurredAt = new Date();

  constructor(public readonly aggregateId: string) { }
}
