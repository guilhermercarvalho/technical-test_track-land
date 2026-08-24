import { IDomainEvent } from './domain-event.interface';

export class EstoqueDisponivelNovamente implements IDomainEvent {
  public readonly eventName = 'EstoqueDisponivelNovamente';
  public readonly occurredAt = new Date();
  constructor(
    public readonly aggregateId: string,
    public readonly dispositivosRecuperados: string[],
  ) { }
}
