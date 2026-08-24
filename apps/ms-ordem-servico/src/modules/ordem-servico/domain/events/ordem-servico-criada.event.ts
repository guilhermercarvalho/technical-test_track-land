import { DomainEvent } from './domain-event.interface';

export class OrdemServicoCriada implements DomainEvent {
  readonly eventName = 'OrdemServicoCriada';
  readonly occurredAt = new Date();

  constructor(
    public readonly aggregateId: string,
    public readonly clienteId: string,
    public readonly veiculoId: string,
    public readonly perfilMonitoramentoId: string,
  ) { }
}
