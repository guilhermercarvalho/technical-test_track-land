import { StatusOS } from '@domain/value-objects/status-os.enum';
import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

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

  @Column({
    type: 'enum',
    enum: StatusOS,
    default: StatusOS.CRIADA,
  })
  status!: StatusOS;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  dataCriacao!: Date;

  alocar() {
    this.status = StatusOS.ALOCADA;
  }

  marcarPendenteEstoque() {
    this.status = StatusOS.PENDENTE_ESTOQUE;
  }

  cancelar() {
    this.status = StatusOS.CANCELADA;
  }
}
