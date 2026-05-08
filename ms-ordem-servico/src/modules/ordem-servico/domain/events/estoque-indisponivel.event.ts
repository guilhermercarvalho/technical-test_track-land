import { DomainEvent } from './domain-event.interface';

export class EstoqueIndisponivel implements DomainEvent {
  readonly eventName = 'EstoqueIndisponivel';
  readonly occurredAt = new Date();

  constructor(
    public readonly aggregateId: string,
    public readonly clienteId: string,
    public readonly dispositivosFaltantes: string[],
  ) { }
}
