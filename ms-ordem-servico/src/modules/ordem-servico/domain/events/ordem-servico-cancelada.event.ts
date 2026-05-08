import { DomainEvent } from './domain-event.interface';

export class OrdemServicoCancelada implements DomainEvent {
  readonly eventName = 'OrdemServicoCancelada';
  readonly occurredAt = new Date();

  constructor(public readonly aggregateId: string) { }
}
