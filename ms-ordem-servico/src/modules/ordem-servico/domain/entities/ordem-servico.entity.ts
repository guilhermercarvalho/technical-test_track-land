import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { StatusOS } from '../value-objects/status-os.enum';
import { DomainEvent } from '@domain/events/domain-event.interface';
import { OrdemServicoCriada } from '@domain/events/ordem-servico-criada.event';
import { StatusInvalidoException } from '@domain/exceptions/ordem-servico.exception';
import { OrdemServicoAlocada } from '@domain/events/ordem-servico-alocada.event';
import { OrdemServicoCancelada } from '@domain/events/ordem-servico-cancelada.event';
import { randomUUID } from 'crypto';

@Entity('ordem_servico')
export class OrdemServico {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  clienteId!: string;

  @Column({ type: 'uuid' })
  veiculoId!: string;

  @Column({ type: 'uuid' })
  perfilMonitoramentoId!: string;

  @Column({ type: 'enum', enum: StatusOS, default: StatusOS.CRIADA })
  status!: StatusOS;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  dataCriacao!: Date;

  private _domainEvents: DomainEvent[] = [];

  // ---- Comportamentos de negócio ----

  static criar(clienteId: string, veiculoId: string, perfilMonitoramentoId: string): OrdemServico {
    const os = new OrdemServico();
    os.id = randomUUID();
    os.clienteId = clienteId;
    os.veiculoId = veiculoId;
    os.perfilMonitoramentoId = perfilMonitoramentoId;
    os.status = StatusOS.CRIADA;

    os.addDomainEvent(new OrdemServicoCriada(os.id, clienteId, veiculoId, perfilMonitoramentoId));
    return os;
  }

  alocar(): void {
    if (this.status !== StatusOS.CRIADA && this.status !== StatusOS.PENDENTE_ESTOQUE) {
      throw new StatusInvalidoException(this.status, StatusOS.ALOCADA);
    }
    this.status = StatusOS.ALOCADA;
    this.addDomainEvent(new OrdemServicoAlocada(this.id));
  }

  marcarPendenteEstoque(): void {
    if (this.status !== StatusOS.CRIADA) {
      throw new StatusInvalidoException(this.status, StatusOS.PENDENTE_ESTOQUE);
    }
    this.status = StatusOS.PENDENTE_ESTOQUE;
    // Nenhum evento adicional por enquanto, pois a pendência será gerenciada por eventos externos
  }

  cancelar(): void {
    if (this.status === StatusOS.CANCELADA) {
      return; // já cancelada
    }
    this.status = StatusOS.CANCELADA;
    this.addDomainEvent(new OrdemServicoCancelada(this.id));
  }

  // ---- Gerenciamento de eventos ----

  private addDomainEvent(event: DomainEvent): void {
    this._domainEvents.push(event);
  }

  get domainEvents(): ReadonlyArray<DomainEvent> {
    return this._domainEvents;
  }

  clearDomainEvents(): void {
    this._domainEvents = [];
  }
}
