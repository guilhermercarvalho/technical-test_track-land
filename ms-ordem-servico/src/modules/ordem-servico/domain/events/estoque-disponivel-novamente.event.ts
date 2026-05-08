import { DomainEvent } from './domain-event.interface';

export class EstoqueDisponivelNovamente implements DomainEvent {
  readonly eventName = 'EstoqueDisponivelNovamente';
  readonly occurredAt = new Date();

  constructor(public readonly aggregateId: string) { }
}
